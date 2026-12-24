import { APIRequestContext, Page, Request, expect, request as pwRequest, test } from '@playwright/test';
import { PASSWORD, USERS, login } from './support';

// QA area: trips (search, create/edit, detail, driver actions).
// Seed trips are READ-ONLY here; every mutation uses trips created by this file
// on a per-run unique departure location (RUN), so searches can be isolated.

const GW = 'http://localhost:8080/api/v1';
const KC = 'http://localhost:8180/realms/covoiturage/protocol/openid-connect/token';
const SEED = {
  driverId: 'de52fb30-f034-4d55-96f5-2c3b86418106',
  ghazela: '0ba62e3b-3a51-4a49-9227-aab529f1bb2b',
  tunis: 'fa8ee7ff-ce6b-4441-9afe-7cb946964c08',
  sousse: '194ed3c8-41d6-4be3-8240-810b47b01db6',
  TRIP_FUTURE: '3967d2ff-a250-4783-8e38-4818c5cb08cb',
  TRIP_SOUSSE: '0dacff98-2a5a-4fab-83fc-7200706e9fd7',
  TRIP_LIVE: '095dbac3-5b75-4f57-be24-5cba1bbc1178',
  TRIP_COMPLETED: '7078350d-4373-4570-9e6c-1087404cc7d9',
};
const RUN = `QAtrips${Date.now()}`;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

let api: APIRequestContext;
let runLocId = '';

async function token(username: string): Promise<string> {
  const r = await api.post(KC, { form: { client_id: 'campusride-api', grant_type: 'password', username, password: PASSWORD } });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).access_token;
}
async function gw(username: string, method: 'GET' | 'POST' | 'PATCH', path: string, data?: unknown) {
  const r = await api.fetch(`${GW}${path}`, { method, data, headers: { Authorization: `Bearer ${await token(username)}` } });
  return { status: r.status(), body: r.status() === 204 ? null : await r.json().catch(() => null) };
}
async function createTrip(inMs: number, places = 3, prix = 6, departureId = runLocId, arrivalId = SEED.tunis) {
  const r = await gw(USERS.driver, 'POST', '/trips', {
    departureId, arrivalId, date: new Date(Date.now() + inMs).toISOString(), places, prix,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string; date: string; places: number; prix: number };
}
/** ISO instant -> <input type=datetime-local> value in Africa/Tunis (UTC+1, no DST). */
const tunisLocal = (d: Date | string) => new Date(new Date(d).getTime() + 60 * MIN).toISOString().slice(0, 16);

/** Collects every gateway mutation (POST/PUT/PATCH/DELETE under /api/). */
function watchMutations(page: Page) {
  const seen: Request[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) seen.push(r);
  });
  return seen;
}
const tripLink = (page: Page, id: string) => page.locator(`a[href="/trips/${id}"]`);
const results = (page: Page) => page.getByRole('region', { name: 'Résultats' }).or(page.locator('section[aria-labelledby="results-title"]'));

test.beforeAll(async () => {
  api = await pwRequest.newContext();
  const r = await gw(USERS.driver, 'POST', '/trips/locations', { campus: RUN, ville: 'QA Ville', adresse: '1 rue QA' });
  expect(r.status).toBeLessThan(300);
  runLocId = r.body.id;
});
test.afterAll(async () => api?.dispose());

// ---------------------------------------------------------------- 1. Search
test.describe('search /trips', () => {
  test.beforeEach(async ({ page }) => login(page, USERS.passenger1, '/trips'));

  test('lists the seed PUBLISHED trips, single h1', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trajets');
    // The default page holds 20 items; filter by seed route to be robust against other agents' trips.
    await page.goto('/trips?from=Ghazela');
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();
    await page.goto('/trips?from=Centre-ville&to=Sousse');
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toBeVisible();
    // COMPLETED trips are never listed.
    await page.goto('/trips?from=Centre-ville&to=Ghazela');
    await expect(tripLink(page, SEED.TRIP_COMPLETED)).toHaveCount(0);
  });

  test('from/to substring filters (case-insensitive), via the form', async ({ page }) => {
    await page.getByLabel('Départ').fill('Ghazela');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/from=Ghazela/);
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toHaveCount(0);

    await page.getByLabel('Départ').fill('');
    await page.getByLabel('Arrivée').fill('sousse');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/to=sousse/);
    await expect(page).not.toHaveURL(/from=/);
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toBeVisible();
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toHaveCount(0);
  });

  test('date filter (YYYY-MM-DD) and maxPrice filter', async ({ page }) => {
    const futureDay = (await gw(USERS.passenger1, 'GET', `/trips/${SEED.TRIP_FUTURE}`)).body.date as string;
    const day = tunisLocal(futureDay).slice(0, 10);
    await page.getByLabel('Date', { exact: true }).fill(day);
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(new RegExp(`date=${day}`));
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toHaveCount(0);

    await page.getByRole('button', { name: 'Effacer' }).click();
    await expect(page).not.toHaveURL(/date=/);
    await page.getByLabel('Départ').fill('Ghazela');
    await page.getByLabel('Prix max (TND)').fill('6');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/maxPrice=6/);
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible(); // 5 TND
    await page.getByLabel('Prix max (TND)').fill('4');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/maxPrice=4/);
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toHaveCount(0);
  });

  test('date filter uses the local (Tunis) calendar day', async ({ page }) => {
    // Trip at 00:30 Tunis time on day D == 23:30 UTC on D-1.
    const d = new Date(Date.now() + 5 * DAY);
    const localDay = tunisLocal(d).slice(0, 10);
    const at = new Date(`${localDay}T00:30:00+01:00`);
    const t = await createTrip(at.getTime() - Date.now());
    await page.goto(`/trips?from=${RUN}`);
    await page.getByLabel('Date', { exact: true }).fill(localDay);
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(new RegExp(`date=${localDay}`));
    await expect(tripLink(page, t.id), 'trip departing 00:30 local on the chosen day should match').toBeVisible();
  });

  test('negative maxPrice is blocked client-side', async ({ page }) => {
    const gets: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/v1/trips?')) gets.push(r.url()); });
    const price = page.getByLabel('Prix max (TND)');
    await expect(price).not.toHaveAttribute('aria-invalid', 'true');
    await price.fill('-1');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.locator('#maxPrice-err')).toHaveText('La valeur minimale est 0.');
    await expect(price).toHaveAttribute('aria-invalid', 'true');
    await expect(page).not.toHaveURL(/maxPrice/);
    expect(gets.filter((u) => u.includes('maxPrice=-'))).toEqual([]);
  });

  test('URL params restored on reload and back/forward', async ({ page }) => {
    await page.getByLabel('Départ').fill('Ghazela');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/from=Ghazela/);
    await page.reload();
    await expect(page.getByLabel('Départ')).toHaveValue('Ghazela');
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toHaveCount(0);

    await page.getByLabel('Départ').fill('');
    await page.getByLabel('Arrivée').fill('Sousse');
    await page.getByLabel('Prix max (TND)').fill('20');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/to=Sousse/);
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/from=Ghazela/);
    await expect(page.getByLabel('Départ')).toHaveValue('Ghazela');
    await expect(page.getByLabel('Arrivée')).toHaveValue('');
    await expect(page.getByLabel('Prix max (TND)')).toHaveValue('');
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(/to=Sousse/);
    await expect(page.getByLabel('Arrivée')).toHaveValue('Sousse');
    await expect(page.getByLabel('Prix max (TND)')).toHaveValue('20');
    await expect(tripLink(page, SEED.TRIP_SOUSSE)).toBeVisible();
  });

  test('pagination: Suivant disabled with < 20 results; page param works', async ({ page }) => {
    await page.goto('/trips?from=Ghazela');
    await expect(tripLink(page, SEED.TRIP_FUTURE)).toBeVisible();
    const pager = page.getByRole('navigation', { name: 'Pagination' });
    await expect(pager.getByText('Page 1')).toBeVisible();
    await expect(pager.getByRole('button', { name: 'Précédent' })).toBeDisabled();
    await expect(pager.getByRole('button', { name: 'Suivant' })).toBeDisabled();
    await page.goto('/trips?from=Ghazela&page=1');
    await expect(pager.getByText('Page 2')).toBeVisible();
    await expect(pager.getByRole('button', { name: 'Précédent' })).toBeEnabled();
    await pager.getByRole('button', { name: 'Précédent' }).click();
    await expect(page).not.toHaveURL(/page=/);
    await expect(pager.getByText('Page 1')).toBeVisible();
  });

  test('empty state', async ({ page }) => {
    await page.goto(`/trips?from=nothing-${RUN}`);
    await expect(page.getByRole('status').filter({ hasText: 'Aucun trajet ne correspond à votre recherche.' })).toBeVisible();
  });

  test('"Mes trajets" as a non-driver is empty', async ({ page }) => {
    await page.getByRole('link', { name: 'Mes trajets (conducteur)' }).click();
    await expect(page).toHaveURL(/mine=1/);
    await expect(page.getByRole('link', { name: 'Mes trajets (conducteur)' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Aucun trajet publié à votre nom sur cette page.')).toBeVisible();
  });
});

test('"Mes trajets (conducteur)" shows only driver1 trips', async ({ page }) => {
  const mine = await createTrip(6 * DAY);
  await login(page, USERS.driver, '/trips');
  await page.getByRole('link', { name: 'Mes trajets (conducteur)' }).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(tripLink(page, mine.id)).toBeVisible();
  const all = (await gw(USERS.driver, 'GET', '/trips/mine?size=100')).body as { id: string; driverId: string }[];
  const driverIds = new Set(all.filter((t) => t.driverId === SEED.driverId).map((t) => t.id));
  const hrefs = await results(page).locator('a[href^="/trips/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('/')[2]));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const id of hrefs) expect(driverIds.has(id), `trip ${id} is driver1's`).toBeTruthy();
});

// ---------------------------------------------------------------- 2. Create
test.describe('create /trips/new as driver1', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, USERS.driver, '/trips/new');
    await expect(page.getByRole('heading', { level: 1, name: 'Proposer un trajet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publier le trajet' })).toBeVisible();
  });

  const dep = (p: Page) => p.getByRole('combobox', { name: /^Départ/ });
  const arr = (p: Page) => p.getByRole('combobox', { name: /^Arrivée/ });
  const date = (p: Page) => p.getByLabel(/Date et heure de départ/);
  const places = (p: Page) => p.getByLabel(/Places proposées/);
  const prix = (p: Page) => p.getByLabel(/Prix par place/);
  const submit = (p: Page) => p.getByRole('button', { name: 'Publier le trajet' }).click();
  const fillValid = async (p: Page) => {
    await dep(p).selectOption(runLocId);
    await arr(p).selectOption(SEED.tunis);
    await date(p).fill(tunisLocal(new Date(Date.now() + 3 * DAY)));
    await places(p).fill('3');
    await prix(p).fill('7.5');
  };

  test('no errors before interaction; empty submit shows field errors and sends nothing', async ({ page }) => {
    const muts = watchMutations(page);
    await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
    await expect(page.locator('#departureId-err')).toHaveText('');
    await submit(page);
    await expect(page.locator('#departureId-err')).toHaveText('Ce champ est obligatoire.');
    await expect(page.locator('#arrivalId-err')).toHaveText('Ce champ est obligatoire.');
    await expect(page.locator('#date-err')).toHaveText('Ce champ est obligatoire.');
    await expect(dep(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(date(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(dep(page)).toHaveAttribute('aria-describedby', 'departureId-err');
    expect(muts.map((r) => r.url())).toEqual([]);
  });

  test('same departure and arrival is rejected client-side', async ({ page }) => {
    const muts = watchMutations(page);
    await fillValid(page);
    await arr(page).selectOption(runLocId);
    await submit(page);
    await expect(page.locator('#arrivalId-err')).toHaveText('Doit être différent du départ.');
    await expect(arr(page)).toHaveAttribute('aria-invalid', 'true');
    expect(muts).toHaveLength(0);
  });

  test('past date is rejected client-side', async ({ page }) => {
    const muts = watchMutations(page);
    await fillValid(page);
    await date(page).fill(tunisLocal(new Date(Date.now() - DAY)));
    await submit(page);
    await expect(page.locator('#date-err')).toHaveText('La date doit être dans le futur.');
    await expect(date(page)).toHaveAttribute('aria-invalid', 'true');
    expect(muts).toHaveLength(0);
  });

  for (const [val, msg] of [['0', 'La valeur minimale est 1.'], ['1.5', 'Format invalide.'], ['-2', /./]] as const) {
    test(`places=${val} is rejected client-side`, async ({ page }) => {
      const muts = watchMutations(page);
      await fillValid(page);
      await places(page).fill(val);
      await submit(page);
      await expect(page.locator('#places-err')).toHaveText(msg);
      await expect(places(page)).toHaveAttribute('aria-invalid', 'true');
      expect(muts).toHaveLength(0);
    });
  }

  test('negative price is rejected client-side', async ({ page }) => {
    const muts = watchMutations(page);
    await fillValid(page);
    await prix(page).fill('-1');
    await submit(page);
    await expect(page.locator('#prix-err')).toHaveText('La valeur minimale est 0.');
    await expect(prix(page)).toHaveAttribute('aria-invalid', 'true');
    expect(muts).toHaveLength(0);
  });

  test('empty places/price are rejected client-side', async ({ page }) => {
    const muts = watchMutations(page);
    await fillValid(page);
    await places(page).fill('');
    await prix(page).fill('');
    await submit(page);
    await expect(page.locator('#places-err')).toHaveText('Ce champ est obligatoire.');
    await expect(page.locator('#prix-err')).toHaveText('Ce champ est obligatoire.');
    expect(muts).toHaveLength(0);
  });

  test('"Nouveau lieu" dialog: blank blocked, Esc closes + restores focus, creates and selects', async ({ page }) => {
    const muts = watchMutations(page);
    const opener = page.getByRole('button', { name: 'Nouveau lieu' }).first();
    await opener.click();
    const dlg = page.getByRole('dialog', { name: 'Nouveau lieu' });
    await expect(dlg).toBeVisible();
    // blank (and whitespace-only) submit
    await dlg.getByLabel(/Campus/).fill('   ');
    await dlg.getByRole('button', { name: 'Ajouter le lieu' }).click();
    for (const f of ['ville', 'adresse']) await expect(dlg.locator(`#loc-${f}-err`)).toHaveText('Ce champ est obligatoire.');
    await expect(dlg.locator('#loc-campus-err')).not.toContainText('obligatoire'); // campus is optional
    await expect(dlg.getByLabel(/Ville/)).toHaveAttribute('aria-invalid', 'true');
    expect(muts).toHaveLength(0);

    // Esc closes, focus back on the opener
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(opener).toBeFocused();

    // Annuler button closes too
    await opener.click();
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel(/Campus/)).toHaveValue(''); // form reset on reopen
    await dlg.getByRole('button', { name: 'Annuler' }).click();
    await expect(dlg).toBeHidden();

    // create (arrival target)
    const name = `${RUN}-dlg`;
    await page.getByRole('button', { name: 'Nouveau lieu' }).nth(1).click();
    await dlg.getByLabel(/Campus/).fill(name);
    await dlg.getByLabel(/Ville/).fill('Bizerte');
    await dlg.getByLabel(/Adresse/).fill('2 rue QA');
    await dlg.getByRole('button', { name: 'Ajouter le lieu' }).click();
    await expect(dlg).toBeHidden();
    expect(muts.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual(['POST /api/v1/trips/locations']);
    expect(muts[0].postDataJSON()).toEqual({ campus: name, ville: 'Bizerte', adresse: '2 rue QA' });
    await expect(arr(page).locator('option:checked')).toHaveText(new RegExp(name));
    const locs = (await gw(USERS.driver, 'GET', '/trips/locations')).body as { id: string; campus: string }[];
    const created = locs.find((l) => l.campus === name);
    expect(created).toBeTruthy();
    await expect(arr(page)).toHaveValue(created!.id);
  });

  test('valid trip is created, lands on detail, matches API', async ({ page }) => {
    const muts = watchMutations(page);
    await fillValid(page);
    const local = await date(page).inputValue();
    await submit(page);
    await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/);
    const id = page.url().split('/').pop()!;
    expect(muts.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual(['POST /api/v1/trips']);
    const body = muts[0].postDataJSON();
    expect(body).toMatchObject({ departureId: runLocId, arrivalId: SEED.tunis, places: 3, prix: 7.5 });

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${RUN} → Centre-ville`);
    await expect(page.getByText('Publié', { exact: true })).toBeVisible();
    const t = (await gw(USERS.driver, 'GET', `/trips/${id}`)).body;
    expect(t).toMatchObject({ status: 'PUBLISHED', places: 3, prix: 7.5, driverId: SEED.driverId });
    expect(t.departure.id).toBe(runLocId);
    expect(t.arrival.id).toBe(SEED.tunis);
    expect(tunisLocal(t.date)).toBe(local);
    const dl = page.locator('dl');
    await expect(dl).toContainText('7,5');
    await expect(dl).toContainText('Places restantes3');
  });
});

test('user without a vehicle sees the form, and gets the "ajouter un véhicule" alert on submit (403)', async ({ page }) => {
  await login(page, USERS.passenger2, '/trips/new');
  await page.getByRole('combobox', { name: /^Départ/ }).selectOption(runLocId);
  await page.getByRole('combobox', { name: /^Arrivée/ }).selectOption(SEED.tunis);
  await page.getByLabel(/Date et heure de départ/).fill(tunisLocal(new Date(Date.now() + 3 * DAY)));
  await page.getByLabel(/Places proposées/).fill('2');
  await page.getByLabel(/Prix par place/).fill('5');
  await page.getByRole('button', { name: 'Publier le trajet' }).click();
  await expect(page.getByText('Vous ne pouvez pas encore proposer de trajet.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Ajouter un véhicule/ })).toHaveAttribute('href', '/profile');
  await expect(page.getByRole('button', { name: 'Publier le trajet' })).toHaveCount(0);
});

// ---------------------------------------------------------------- 3. Detail
test.describe('detail', () => {
  test('non-driver on a PUBLISHED trip: info, driver link, booking + contact, no manage', async ({ page }) => {
    await login(page, USERS.passenger1, `/trips/${SEED.TRIP_FUTURE}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ESPRIT Ghazela → Centre-ville');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByText('Publié', { exact: true })).toBeVisible();
    const dl = page.locator('dl');
    await expect(dl).toContainText('ESPRIT Ghazela, Ariana');
    await expect(dl).toContainText('Pôle technologique El Ghazela');
    await expect(dl).toContainText('Centre-ville, Tunis');
    await expect(dl).toContainText('Places restantes');
    await expect(dl).toContainText(/5[,.]0*\s*(TND|DT)/);
    const driverLink = dl.getByRole('link');
    await expect(driverLink).toHaveAttribute('href', `/users/${SEED.driverId}`);
    await expect(driverLink).not.toHaveText(/Voir le profil/); // resolved name
    await expect(page.getByRole('heading', { name: 'Réserver' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Contacter le conducteur/ }).or(page.getByRole('link', { name: /Ouvrir la conversation/ }))).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Gérer le trajet' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Suivre le trajet' })).toHaveCount(0); // > 30 min away
    await driverLink.click();
    await expect(page).toHaveURL(new RegExp(`/users/${SEED.driverId}$`));
  });

  test('driver on own future trip: manage actions, Démarrer disabled with hint, no booking/contact', async ({ page }) => {
    await login(page, USERS.driver, `/trips/${SEED.TRIP_FUTURE}`);
    await expect(page.getByRole('heading', { name: 'Gérer le trajet' })).toBeVisible();
    await expect(page.locator('dl')).toContainText('(vous)');
    const start = page.getByRole('button', { name: 'Démarrer le trajet' });
    await expect(start).toBeDisabled();
    await expect(start).toHaveAttribute('aria-describedby', 'start-hint');
    await expect(page.locator('#start-hint')).toHaveText(/30 minutes avant le départ/);
    await expect(page.getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', `/trips/${SEED.TRIP_FUTURE}/edit`);
    await expect(page.getByRole('button', { name: 'Terminer' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Annuler le trajet' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Réserver' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Contacter le conducteur/ })).toHaveCount(0);
  });

  for (const who of ['passenger1', 'driver'] as const) {
    test(`COMPLETED trip as ${who}: feedback section, no driver actions, no booking`, async ({ page }) => {
      await login(page, USERS[who], `/trips/${SEED.TRIP_COMPLETED}`);
      await expect(page.getByText('Terminé', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Avis et signalements' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Gérer le trajet' })).toHaveCount(0);
      for (const n of ['Terminer', 'Annuler le trajet', 'Démarrer le trajet']) await expect(page.getByRole('button', { name: n })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Modifier' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Réserver' })).toHaveCount(0);
    });
  }

  test('trip within 30 min: driver "Démarrer" enabled -> /live; passenger sees "Suivre"', async ({ browser }) => {
    const t = await createTrip(10 * MIN, 2, 3);
    const dctx = await browser.newContext();
    const d = await dctx.newPage();
    await login(d, USERS.driver, `/trips/${t.id}`);
    await expect(d.getByRole('button', { name: 'Démarrer le trajet' })).toHaveCount(0);
    await expect(d.locator('#start-hint')).toHaveCount(0);
    await d.getByRole('link', { name: 'Démarrer le trajet' }).click();
    await expect(d).toHaveURL(new RegExp(`/trips/${t.id}/live$`));
    await dctx.close();

    const pctx = await browser.newContext();
    const p = await pctx.newPage();
    await login(p, USERS.passenger1, `/trips/${t.id}`);
    await p.getByRole('link', { name: 'Suivre le trajet' }).click();
    await expect(p).toHaveURL(new RegExp(`/trips/${t.id}/live$`));
    await pctx.close();
  });

  test('random uuid shows a 404 state without crashing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await login(page, USERS.passenger1, `/trips/${crypto.randomUUID()}`);
    await expect(page.getByText(/Ce trajet n.existe pas\./)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trajet');
    await expect(page.getByRole('link', { name: '← Tous les trajets' })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

// ---------------------------------------------------------------- 4. Edit
test.describe('edit', () => {
  test('pre-filled; PATCH carries only changed fields; no-op sends nothing', async ({ page }) => {
    const t = await createTrip(4 * DAY, 3, 6);
    await login(page, USERS.driver, `/trips/${t.id}/edit`);
    await expect(page.getByRole('heading', { level: 1, name: 'Modifier le trajet' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Départ/ })).toHaveValue(runLocId);
    await expect(page.getByRole('combobox', { name: /^Arrivée/ })).toHaveValue(SEED.tunis);
    await expect(page.getByLabel(/Date et heure de départ/)).toHaveValue(tunisLocal(t.date));
    await expect(page.getByLabel(/Places restantes/)).toHaveValue('3');
    await expect(page.getByLabel(/Prix par place/)).toHaveValue('6');

    const muts = watchMutations(page);
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(page.getByText('Aucune modification à enregistrer.')).toBeVisible();
    expect(muts).toHaveLength(0);

    // invalid edit blocked
    await page.getByLabel(/Places restantes/).fill('-1');
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(page.locator('#places-err')).toHaveText('La valeur minimale est 0.');
    expect(muts).toHaveLength(0);

    await page.getByLabel(/Places restantes/).fill('2');
    await page.getByLabel(/Prix par place/).fill('4.5');
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${t.id}$`));
    expect(muts.map((r) => r.method())).toEqual(['PATCH']);
    expect(muts[0].postDataJSON()).toEqual({ places: 2, prix: 4.5 });
    const after = (await gw(USERS.driver, 'GET', `/trips/${t.id}`)).body;
    expect(after).toMatchObject({ places: 2, prix: 4.5, date: t.date });
    await expect(page.locator('dl')).toContainText('Places restantes2');
  });

  test('regression: editing price of a trip whose (unchanged) date is now past still succeeds', async ({ page }) => {
    test.setTimeout(180_000);
    const t = await createTrip(40_000, 3, 6);
    await login(page, USERS.driver, `/trips/${t.id}`);
    // wait (backend-side condition) until the departure has passed
    await expect.poll(() => Date.now() > new Date(t.date).getTime() + 2_000, { timeout: 60_000, intervals: [2_000] }).toBe(true);
    await page.goto(`/trips/${t.id}/edit`);
    await expect(page.getByLabel(/Prix par place/)).toHaveValue('6');
    const muts = watchMutations(page);
    await page.getByLabel(/Prix par place/).fill('8');
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(page.locator('#date-err')).toHaveText('');
    await expect(page).toHaveURL(new RegExp(`/trips/${t.id}$`));
    expect(muts[0].postDataJSON()).toEqual({ prix: 8 });
    expect((await gw(USERS.driver, 'GET', `/trips/${t.id}`)).body.prix).toBe(8);
  });

  test('changing the date to the past on edit is blocked', async ({ page }) => {
    const t = await createTrip(4 * DAY);
    await login(page, USERS.driver, `/trips/${t.id}/edit`);
    await expect(page.getByLabel(/Prix par place/)).toHaveValue('6');
    const muts = watchMutations(page);
    await page.getByLabel(/Date et heure de départ/).fill(tunisLocal(new Date(Date.now() - DAY)));
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(page.locator('#date-err')).toHaveText('La date doit être dans le futur.');
    expect(muts).toHaveLength(0);
  });

  test('non-driver opening /edit is refused', async ({ page }) => {
    const t = await createTrip(4 * DAY);
    await login(page, USERS.passenger1, `/trips/${t.id}/edit`);
    await expect(page.getByText('Modification impossible.')).toBeVisible();
    await expect(page.getByText(/Seul le conducteur ou un administrateur/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enregistrer les modifications' })).toHaveCount(0);
  });

  test('backend refuses a non-driver PATCH (403)', async () => {
    const t = await createTrip(4 * DAY);
    expect((await gw(USERS.passenger1, 'PATCH', `/trips/${t.id}`, { prix: 1 })).status).toBe(403);
  });
});

// ---------------------------------------------------------------- 5. Cancel / Terminer
test.describe('cancel and complete', () => {
  for (const kind of ['cancel', 'complete'] as const) {
    test(`${kind}: confirm dialog aborts (Esc, Retour), then confirms; status updates in place`, async ({ page }) => {
      const t = await createTrip(5 * DAY);
      const keep = await createTrip(5 * DAY + MIN);
      await login(page, USERS.driver, `/trips/${t.id}`);
      const trigger = page.getByRole('button', { name: kind === 'cancel' ? 'Annuler le trajet' : 'Terminer' });
      const dlg = page.getByRole('dialog');
      const muts = watchMutations(page);

      await trigger.click();
      await expect(dlg).toBeVisible();
      await expect(dlg.getByRole('heading')).toHaveText(kind === 'cancel' ? 'Annuler ce trajet ?' : 'Marquer ce trajet comme terminé ?');
      await expect(dlg.getByRole('button', { name: 'Retour' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
      await expect(trigger).toBeFocused();

      await trigger.click();
      await dlg.getByRole('button', { name: 'Retour' }).click();
      await expect(dlg).toBeHidden();
      expect(muts).toHaveLength(0);

      await trigger.click();
      await dlg.getByRole('button', { name: kind === 'cancel' ? 'Annuler le trajet' : 'Terminer le trajet' }).click();
      await expect(dlg).toBeHidden();
      await expect(page.getByText(kind === 'cancel' ? 'Annulé' : 'Terminé', { exact: true })).toBeVisible();
      expect(muts.map((r) => r.method())).toEqual(['PATCH']);
      expect(muts[0].postDataJSON()).toEqual({ status: kind === 'cancel' ? 'CANCELLED' : 'COMPLETED' });
      await expect(page.getByRole('heading', { name: 'Gérer le trajet' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Modifier' })).toHaveCount(0);
      expect((await gw(USERS.driver, 'GET', `/trips/${t.id}`)).body.status).toBe(kind === 'cancel' ? 'CANCELLED' : 'COMPLETED');
      if (kind === 'complete') await expect(page.getByRole('heading', { name: 'Avis et signalements' })).toBeVisible();

      // closed trips disappear from search
      await page.goto(`/trips?from=${RUN}`);
      await expect(tripLink(page, keep.id)).toBeVisible();
      await expect(tripLink(page, t.id)).toHaveCount(0);

      // and the edit page refuses them
      await page.goto(`/trips/${t.id}/edit`);
      await expect(page.getByText('Ce trajet est annulé ou terminé.')).toBeVisible();
    });
  }
});
