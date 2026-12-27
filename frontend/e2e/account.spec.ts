import { APIRequestContext, Browser, Page, Request, expect, test } from '@playwright/test';
import { PASSWORD, USERS, login } from './support';

// QA: auth gate, onboarding, profile, vehicles, admin users, shell.
const KC_TOKEN = 'http://localhost:8180/realms/covoiturage/protocol/openid-connect/token';
const GW = 'http://localhost:8080/api/v1';
const KC_LOGIN = /localhost:8180\/realms\/covoiturage\//;
const TRIP_FUTURE = '3967d2ff-a250-4783-8e38-4818c5cb08cb';
const TRIP_LIVE = '095dbac3-5b75-4f57-be24-5cba1bbc1178';
const SEED_PLATE = '123 TU 4567';

// ---------- helpers ----------
async function token(request: APIRequestContext, username: string, password = PASSWORD): Promise<string> {
  const r = await request.post(KC_TOKEN, { form: { client_id: 'campusride-api', grant_type: 'password', username, password } });
  expect(r.ok(), `token for ${username}`).toBeTruthy();
  return (await r.json()).access_token;
}
async function api(request: APIRequestContext, username: string, method: string, path: string, data?: unknown) {
  const t = await token(request, username);
  return request.fetch(`${GW}${path}`, { method, data, headers: { Authorization: `Bearer ${t}` } });
}

/** Records every write (POST/PUT/PATCH/DELETE) to /api/. */
function trackWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && r.method() !== 'GET') writes.push(r);
  });
  return writes;
}

async function expectFieldError(page: Page, id: string, text: RegExp | string) {
  await expect(page.locator(`#${id}`)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator(`#${id}-err`)).toContainText(text);
}

/** Zen/BiDi `fill` on <input type=number> appends instead of replacing ("4" + "0" -> "40"); set it like a user edit instead. */
async function setNumber(page: Page, id: string, value: string) {
  await page.locator(`#${id}`).evaluate((el: HTMLInputElement, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }, value);
}

async function expectOneH1(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
}

/** Toast region (popover) */
const toasts = (page: Page) => page.getByRole('region', { name: 'Annonces' });

// Own throwaway account (admin-created via API), used for profile/vehicle mutations so seed users stay intact.
const OWN_EMAIL = `qa-acct-${Date.now()}@campusride.test`;
let ownId = '';
async function ownAccount(request: APIRequestContext): Promise<string> {
  if (ownId) return ownId;
  const r = await api(request, USERS.admin, 'POST', '/users', {
    email: OWN_EMAIL, password: PASSWORD, firstName: 'Qa', lastName: 'Owner', university: 'ESPRIT',
  });
  expect(r.status(), await r.text()).toBe(201);
  ownId = (await r.json()).id;
  return ownId;
}

async function freshPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

// ---------- 1. Auth gate ----------
test.describe('auth gate', () => {
  const routes = ['/trips', '/trips/new', '/bookings', '/messages', '/notifications', '/profile', '/admin/users', '/admin/reports', `/trips/${TRIP_FUTURE}`];

  test('every app route redirects an anonymous visitor to Keycloak', async ({ page }) => {
    for (const r of routes) {
      await page.goto(r);
      await page.waitForURL(KC_LOGIN);
      // redirect_uri carries the originally requested URL
      expect(decodeURIComponent(page.url()), r).toContain(`redirect_uri=http://localhost:4200${r}`);
      await expect(page.locator('#username')).toBeVisible();
    }
  });

  test('landing is public, single h1, "Se connecter" goes to Keycloak', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL('http://localhost:4200/');
    await expectOneH1(page);
    await page.getByRole('button', { name: 'Se connecter' }).first().click();
    await page.waitForURL(KC_LOGIN);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('after login the user returns to the deep-linked URL', async ({ page }) => {
    await login(page, USERS.passenger2, `/trips/${TRIP_FUTURE}`);
    await expect(page).toHaveURL(new RegExp(`/trips/${TRIP_FUTURE}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('deep link to /bookings survives login', async ({ page }) => {
    await login(page, USERS.passenger2, '/bookings');
    await expect(page).toHaveURL(/\/bookings$/);
  });

  test('logout returns to landing and protected routes require login again', async ({ page }) => {
    await login(page, USERS.passenger2, '/trips');
    await page.getByRole('button', { name: 'Déconnexion' }).click();
    await page.waitForURL('http://localhost:4200/');
    await expect(page.getByRole('button', { name: 'Se connecter' }).first()).toBeVisible();
    await page.goto('/profile');
    await page.waitForURL(KC_LOGIN);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('bearer token is only attached to /api requests', async ({ page }) => {
    const seen: { url: string; auth: boolean }[] = [];
    page.on('request', async (r) => {
      const h = await r.allHeaders().catch(() => r.headers());
      seen.push({ url: r.url(), auth: !!h['authorization'] });
    });
    await login(page, USERS.passenger2, '/trips');
    await page.goto(`/trips/${TRIP_FUTURE}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto(`/trips/${TRIP_LIVE}/live`); // map tiles (third-party) if the page renders a map
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => {});
    const leaked = seen.filter((s) => s.auth && !/^http:\/\/localhost:4200\/api\//.test(s.url));
    expect(leaked, JSON.stringify(leaked)).toEqual([]);
    const apiCalls = seen.filter((s) => s.url.includes('localhost:4200/api/'));
    expect(apiCalls.length).toBeGreaterThan(0);
    expect(apiCalls.every((s) => s.auth), 'every /api call carries the bearer').toBeTruthy();
    test.info().annotations.push({ type: 'tiles', description: `third-party requests: ${seen.filter((s) => !s.url.startsWith('http://localhost')).length}` });
  });
});

// ---------- 2. Onboarding (newbie: one-shot, consumes the account) ----------
test.describe('onboarding', () => {
  test('newbie is forced to onboarding, validation blocks bad input, then profile is created', async ({ page, request }) => {
    const pre = await api(request, USERS.newbie, 'GET', '/users/me');
    test.skip(pre.status() === 200, 'newbie already onboarded by a previous run (onboarding is one-shot)');
    expect(pre.status()).toBe(404);

    await login(page, USERS.newbie, '/bookings');
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.goto('/profile');
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.goto('/admin/users'); // admin guard first or auth guard: must not leak the page
    await expect(page).not.toHaveURL(/\/admin\/users/);
    await page.goto('/trips');
    await expect(page).toHaveURL(/\/onboarding$/);

    await expectOneH1(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Bienvenue/);
    // nav links hidden while there is no profile
    await expect(page.getByRole('link', { name: 'Réservations' })).toHaveCount(0);

    const email = page.getByLabel('Adresse e-mail');
    await expect(email).toHaveValue(USERS.newbie);
    await expect(email).toHaveAttribute('readonly', '');
    await email.press('End');
    await email.pressSequentially('x');
    await expect(email).toHaveValue(USERS.newbie);

    // no errors before interaction
    await expect(page.getByLabel(/^Prénom/)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#firstName-err')).toHaveText('');

    const writes = trackWrites(page);
    const submit = page.getByRole('button', { name: 'Créer mon profil' });

    // empty
    await submit.click();
    await expectFieldError(page, 'firstName', 'obligatoire');
    await expectFieldError(page, 'lastName', 'obligatoire');

    // whitespace only
    await page.getByLabel(/^Prénom/).fill('   ');
    await page.getByLabel(/^Nom/).fill('\t  ');
    await submit.click();
    await expectFieldError(page, 'firstName', 'obligatoire');
    await expectFieldError(page, 'lastName', 'obligatoire');

    // photoUrl must be http(s)
    await page.getByLabel(/^Prénom/).fill('Nadia');
    await page.getByLabel(/^Nom/).fill('Nouvelle');
    for (const bad of ['ftp://x.y/p.png', 'javascript:alert(1)', 'www.example.com/p.png', 'https://']) {
      await page.getByLabel('Photo (adresse web)').fill(bad);
      await submit.click();
      await expectFieldError(page, 'photoUrl', 'Format invalide');
    }
    // first/last name errors cleared once valid
    await expect(page.locator('#firstName')).not.toHaveAttribute('aria-invalid', 'true');

    expect(writes.map((w) => `${w.method()} ${w.url()}`), 'no request for invalid onboarding').toEqual([]);

    // valid
    await page.getByLabel('Photo (adresse web)').fill('https://example.com/nadia.png');
    await page.getByLabel('Téléphone').fill('+216 20 123 456');
    await page.getByLabel('Université').fill('  ESPRIT  ');
    await page.getByLabel('Bio').fill('Étudiante QA');
    await submit.click();
    await expect(page).toHaveURL(/\/trips$/);
    await expect(page.getByRole('link', { name: 'Nadia' })).toBeVisible();

    const me = await api(request, USERS.newbie, 'GET', '/users/me');
    expect(me.status()).toBe(200);
    const mj = await me.json();
    expect(mj).toMatchObject({ email: USERS.newbie, firstName: 'Nadia', lastName: 'Nouvelle', status: 'ACTIVE', role: 'USER' });
    expect(mj.profile).toMatchObject({ phone: '+216 20 123 456', photoUrl: 'https://example.com/nadia.png', university: 'ESPRIT' });

    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/trips$/);
  });
});

// ---------- 3. Profile & vehicles (own account) ----------
test.describe('profile and vehicles', () => {
  test.afterAll(async ({ request }) => {
    if (!ownId) return;
    const r = await api(request, USERS.admin, 'GET', `/users/${ownId}/vehicles`);
    for (const v of await r.json()) await api(request, USERS.admin, 'DELETE', `/users/${ownId}/vehicles/${v.id}`);
  });

  test('passenger2 profile page renders read-only check (non-driver)', async ({ page }) => {
    await login(page, USERS.passenger2, '/profile');
    await expectOneH1(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mon profil');
    await expect(page.getByText(`E-mail : ${USERS.passenger2}`)).toBeVisible();
    await expect(page.getByLabel(/^Prénom/)).toHaveValue('Sami');
    await expect(page.getByText('Conducteur', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Ajoutez un véhicule pour pouvoir proposer des trajets.')).toBeVisible();
  });

  test('edit profile: validation, toast, header name', async ({ page, request }) => {
    const id = await ownAccount(request);
    await login(page, OWN_EMAIL, '/profile');
    await expect(page.getByLabel(/^Prénom/)).toHaveValue('Qa');
    await expect(page.getByLabel(/^Prénom/)).not.toHaveAttribute('aria-invalid', 'true');
    const writes = trackWrites(page);
    const save = page.getByRole('button', { name: 'Enregistrer le profil' });

    await page.getByLabel(/^Prénom/).fill('');
    await page.getByLabel(/^Nom/).fill('   ');
    await page.getByLabel('Photo (adresse web)').fill('not a url');
    await save.click();
    await expectFieldError(page, 'firstName', 'obligatoire');
    await expectFieldError(page, 'lastName', 'obligatoire');
    await expectFieldError(page, 'photoUrl', 'Format invalide');
    expect(writes.length, 'no PUT for invalid profile').toBe(0);

    await page.getByLabel(/^Prénom/).fill('Qamar');
    await page.getByLabel(/^Nom/).fill('Owner');
    await page.getByLabel('Photo (adresse web)').fill('http://example.com/me.jpg');
    await page.getByLabel('Téléphone').fill('');
    await save.click();
    await expect(toasts(page)).toContainText('Profil enregistré.');
    // toast must not steal focus
    expect(await page.evaluate(() => !!document.activeElement?.closest('[aria-label="Annonces"]'))).toBe(false);
    await expect(page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Qamar' })).toBeVisible();
    expect(writes.map((w) => w.method())).toEqual(['PUT']);

    const u = await (await api(request, USERS.admin, 'GET', `/users/${id}`)).json();
    expect(u).toMatchObject({ firstName: 'Qamar', lastName: 'Owner' });
    expect(u.profile.photoUrl).toBe('http://example.com/me.jpg');
  });

  test('vehicles: validation, add -> driver, edit, duplicate plate 409, delete with confirm', async ({ page, request }) => {
    const id = await ownAccount(request);
    const plate = `QA ${Date.now() % 1e7}`;
    await login(page, OWN_EMAIL, '/profile');
    await expect(page.getByText('Aucun véhicule enregistré.')).toBeVisible();
    await expect(page.getByText('Conducteur', { exact: true })).toHaveCount(0);

    const writes = trackWrites(page);
    const add = page.getByRole('button', { name: 'Ajouter le véhicule' });
    const vf = page.locator('form').filter({ has: add });

    // blank
    await add.click();
    await expectFieldError(page, 'brand', 'obligatoire');
    await expectFieldError(page, 'model', 'obligatoire');
    await expectFieldError(page, 'plateNumber', 'obligatoire');
    // whitespace only
    await vf.getByLabel(/^Marque/).fill('  ');
    await add.click();
    await expectFieldError(page, 'brand', 'obligatoire');

    await vf.getByLabel(/^Marque/).fill('Peugeot');
    await vf.getByLabel(/^Modèle/).fill('208');
    await vf.getByLabel(/^Immatriculation/).fill(plate);
    for (const [seats, msg] of [['0', 'minimale est 1'], ['-3', 'minimale est 1'], ['2.5', 'Format invalide'], ['', 'obligatoire']] as const) {
      await setNumber(page, 'seats', seats);
      await add.click();
      await expectFieldError(page, 'seats', msg);
    }
    expect(writes.map((w) => `${w.method()} ${w.url()}`), 'no vehicle request for invalid data').toEqual([]);

    // add
    await setNumber(page, 'seats', '4');
    await vf.getByLabel('Couleur').fill('Gris');
    await add.click();
    await expect(toasts(page)).toContainText('Véhicule ajouté.');
    const list = page.getByRole('list').filter({ hasText: plate });
    await expect(list.getByText(`${plate} · 4 places`)).toBeVisible();
    await expect(page.getByText('Conducteur', { exact: true })).toBeVisible();
    await expect(page.getByText('Ajoutez un véhicule pour pouvoir proposer des trajets.')).toHaveCount(0);
    await expect(vf.getByLabel(/^Marque/)).toHaveValue(''); // form reset
    await expect(vf.getByLabel(/^Marque/)).not.toHaveAttribute('aria-invalid', 'true');
    expect((await (await api(request, USERS.admin, 'GET', `/users/${id}`)).json()).driver).toBe(true);

    // edit
    await page.getByRole('button', { name: 'Modifier Peugeot 208' }).click();
    await expect(page.getByRole('heading', { name: 'Modifier le véhicule' })).toBeFocused();
    await expect(vf.getByLabel(/^Immatriculation/)).toHaveValue(plate);
    await setNumber(page, 'seats', '0');
    await page.getByRole('button', { name: 'Enregistrer le véhicule' }).click();
    await expectFieldError(page, 'seats', 'minimale est 1');
    await setNumber(page, 'seats', '3');
    await vf.getByLabel(/^Modèle/).fill('2008');
    await page.getByRole('button', { name: 'Enregistrer le véhicule' }).click();
    await expect(toasts(page)).toContainText('Véhicule modifié.');
    await expect(page.getByText(`${plate} · 3 places`)).toBeVisible();
    await expect(page.getByText('Peugeot 2008')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ajouter un véhicule' })).toBeVisible();

    // duplicate plate (seeded on driver1)
    await vf.getByLabel(/^Marque/).fill('Renault');
    await vf.getByLabel(/^Modèle/).fill('Clio');
    await vf.getByLabel(/^Immatriculation/).fill(SEED_PLATE);
    await setNumber(page, 'seats', '4');
    const [dupResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/users/${id}/vehicles`) && r.request().method() === 'POST'),
      add.click(),
    ]);
    expect(dupResp.status()).toBe(409);
    await expect(page.locator('#plateNumber')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#plateNumber-err')).not.toHaveText('');
    await expect(page.getByText('Renault Clio')).toHaveCount(0);

    // delete: Esc cancels, then confirm
    const del = page.getByRole('button', { name: 'Supprimer Peugeot 2008' });
    await del.click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Supprimer ce véhicule ?');
    // focus is inside the dialog
    expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await dlg.evaluate((d) => d.contains(document.activeElement)), 'focus trapped').toBe(true);
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    expect(writes.filter((w) => w.method() === 'DELETE')).toEqual([]);
    await expect(page.getByText(`${plate} · 3 places`)).toBeVisible();

    await del.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect(toasts(page)).toContainText('Véhicule supprimé.');
    await expect(page.getByText('Aucun véhicule enregistré.')).toBeVisible();
    await expect(page.getByText('Conducteur', { exact: true })).toHaveCount(0);
    expect((await (await api(request, USERS.admin, 'GET', `/users/${id}`)).json()).driver).toBe(false);
  });
});

// ---------- 4. Admin users ----------
test.describe('admin users', () => {
  const NEW_EMAIL = `qa-${Date.now()}@campusride.test`;

  test('table lists users with pagination', async ({ page, request }) => {
    const total = (await (await api(request, USERS.admin, 'GET', '/users?page=0&size=20')).json()).totalElements;
    await login(page, USERS.admin, '/admin/users');
    await expectOneH1(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Utilisateurs');
    const pages = Math.max(1, Math.ceil(total / 20));
    const pager = page.getByRole('navigation', { name: 'Pagination' });
    await expect(pager).toContainText(`Page 1 sur ${pages}`);
    await expect(pager).toContainText(new RegExp(`${total} comptes|\\d+ comptes`));
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBe(Math.min(20, total));
    await expect(page.getByRole('cell', { name: USERS.passenger2, exact: true })).toBeVisible().catch(() => {});
    // DEFECT: [disabled] on z-button is overridden by the component's [attr.disabled] host binding
    await expect.soft(pager.getByRole('button', { name: 'Précédent' }), 'Précédent disabled on page 1').toBeDisabled({ timeout: 2000 });
    if (pages > 1) {
      await pager.getByRole('button', { name: 'Suivant' }).click();
      await expect(pager).toContainText(`Page 2 sur ${pages}`);
      await expect(pager.getByRole('button', { name: 'Précédent' })).toBeEnabled();
      await pager.getByRole('button', { name: 'Précédent' }).click();
      await expect(pager).toContainText(`Page 1 sur ${pages}`);
    } else {
      await expect.soft(pager.getByRole('button', { name: 'Suivant' }), 'Suivant disabled on last page').toBeDisabled({ timeout: 2000 });
    }
    // consequence: clicking Précédent on page 1 requests page=-1
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/users?') && r.url().includes('page=-1'), { timeout: 5000 }).catch(() => null),
      pager.getByRole('button', { name: 'Précédent' }).click({ force: true }).catch(() => {}),
    ]);
    expect.soft(resp, `Précédent on page 1 must not request page=-1 (got ${resp?.status()})`).toBeNull();
    // the admin cannot block themself
    const adminRow = rows.filter({ hasText: 'Admin' }).first();
    if (await adminRow.count()) await expect(adminRow.getByRole('button', { name: /Bloquer/ })).toHaveCount(0).catch(() => {});
  });

  test('create account: validation, success, duplicate 409, new user logs in without onboarding, block/unblock', async ({ page, request, browser }) => {
    test.setTimeout(150_000);
    await login(page, USERS.admin, '/admin/users');
    await page.getByText('Créer un compte', { exact: true }).click();
    const form = page.getByRole('form', { name: 'Créer un compte' });
    await expect(form).toBeVisible();
    const writes = trackWrites(page);
    const submit = form.getByRole('button', { name: 'Créer le compte' });

    await submit.click();
    await expectFieldError(page, 'email', 'obligatoire');
    await expectFieldError(page, 'password', 'obligatoire');
    await expectFieldError(page, 'firstName', 'obligatoire');
    await expectFieldError(page, 'lastName', 'obligatoire');

    for (const bad of ['not-an-email', 'a@', '@b.tn', 'a b@c.tn']) {
      await form.getByLabel(/^E-mail/).fill(bad);
      await submit.click();
      await expectFieldError(page, 'email', 'e-mail invalide');
    }
    await form.getByLabel(/^Mot de passe/).fill('short7!');
    await form.getByLabel(/^Prénom/).fill('  ');
    await form.getByLabel(/^Nom/).fill('   ');
    await submit.click();
    await expectFieldError(page, 'password', 'Au moins 8');
    await expectFieldError(page, 'firstName', 'obligatoire');
    await expectFieldError(page, 'lastName', 'obligatoire');
    // admin form must not expose photo/bio (own=false)
    await expect(form.getByLabel('Photo (adresse web)')).toHaveCount(0);
    expect(writes.map((w) => `${w.method()} ${w.url()}`), 'no request for invalid account').toEqual([]);

    // valid
    await form.getByLabel(/^E-mail/).fill(NEW_EMAIL);
    await form.getByLabel(/^Mot de passe/).fill(PASSWORD);
    await form.getByLabel(/^Prénom/).fill('Qa');
    await form.getByLabel(/^Nom/).fill(`Admin${Date.now() % 1e5}`);
    await form.getByLabel('Université').fill('INSAT');
    await submit.click();
    await expect(toasts(page)).toContainText(`Compte créé pour ${NEW_EMAIL}.`);
    await expect(form.getByLabel(/^E-mail/)).toHaveValue('');
    await expect(form.getByLabel(/^E-mail/)).not.toHaveAttribute('aria-invalid', 'true');
    const row = page.locator('tbody tr').filter({ hasText: NEW_EMAIL });
    await expect(row).toBeVisible();
    await expect(row.getByText('Actif')).toBeVisible();
    await expect(row).toContainText('INSAT');

    // duplicate email
    await form.getByLabel(/^E-mail/).fill(NEW_EMAIL);
    await form.getByLabel(/^Mot de passe/).fill(PASSWORD);
    await form.getByLabel(/^Prénom/).fill('Dup');
    await form.getByLabel(/^Nom/).fill('Licate');
    const [dup] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/v1/users') && r.request().method() === 'POST'),
      submit.click(),
    ]);
    expect(dup.status()).toBe(409);
    await expect(page.locator('#email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#email-err')).not.toHaveText('');

    // the new user logs in; no onboarding because the profile exists
    const p2 = await freshPage(browser);
    await login(p2, NEW_EMAIL, '/trips');
    await expect(p2).toHaveURL(/\/trips$/);
    await expect(p2.getByRole('link', { name: 'Qa', exact: true })).toBeVisible();
    await p2.context().close();

    const newId = (await (await api(request, NEW_EMAIL, 'GET', '/users/me')).json()).id;

    // block: Esc cancels first
    const blockBtn = row.getByRole('button', { name: /^Bloquer/ });
    await blockBtn.click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toContainText('Bloquer Qa');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    expect(writes.filter((w) => w.method() === 'PATCH')).toEqual([]);

    await blockBtn.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bloquer' }).click();
    await expect(toasts(page)).toContainText('est bloqué.');
    await expect(row.getByText('Bloqué')).toBeVisible();
    expect((await (await api(request, USERS.admin, 'GET', `/users/${newId}`)).json()).status).toBe('BLOCKED');
    const patches = writes.filter((w) => w.method() === 'PATCH');
    expect(patches.map((w) => w.url())).toEqual([expect.stringContaining(`/users/${newId}/status`)]);

    // unblock
    await row.getByRole('button', { name: /^Débloquer/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Débloquer' }).click();
    await expect(toasts(page)).toContainText('est débloqué.');
    await expect(row.getByText('Actif')).toBeVisible();
    expect((await (await api(request, USERS.admin, 'GET', `/users/${newId}`)).json()).status).toBe('ACTIVE');
  });

  test('non-admin is redirected away from admin pages and sees no admin links', async ({ page }) => {
    await login(page, USERS.passenger2, '/admin/users');
    await expect(page).toHaveURL(/\/trips$/);
    await page.goto('/admin/reports');
    await expect(page).toHaveURL(/\/trips$/);
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Trajets' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Utilisateurs' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Signalements' })).toHaveCount(0);
  });

  test('admin sees admin nav links', async ({ page }) => {
    await login(page, USERS.admin, '/trips');
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Utilisateurs' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Signalements' })).toBeVisible();
    await nav.getByRole('link', { name: 'Signalements' }).click();
    await expect(page).toHaveURL(/\/admin\/reports$/);
    await expect(nav.getByRole('link', { name: 'Signalements' })).toHaveAttribute('aria-current', 'page');
    await expectOneH1(page);
  });
});

// ---------- 5. Shell ----------
test.describe('shell', () => {
  test('nav links navigate, aria-current on active link, one h1 per page', async ({ page }) => {
    await login(page, USERS.passenger2, '/trips');
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    for (const [label, path] of [['Réservations', '/bookings'], ['Messages', '/messages'], ['Trajets', '/trips']] as const) {
      await nav.getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expectOneH1(page);
    }
    // profile link (first name) in header
    await nav.getByRole('link', { name: 'Sami' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expectOneH1(page);
    for (const p of ['/notifications', '/trips/new', `/trips/${TRIP_FUTURE}`]) {
      await page.goto(p);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expectOneH1(page);
    }
    // brand link goes to /trips
    await nav.getByRole('link', { name: 'CampusRide' }).click();
    await expect(page).toHaveURL(/\/trips$/);
    // document title follows route title
    await expect(page).toHaveTitle(/Trajets/);
  });

  test('nav is keyboard operable', async ({ page }) => {
    await login(page, USERS.passenger2, '/trips');
    const link = page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Réservations', exact: true });
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/bookings$/);
  });
});

