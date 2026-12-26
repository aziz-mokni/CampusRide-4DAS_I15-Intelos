import { APIRequestContext, Page, expect, request, test } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PASSWORD, USERS, login } from './support';

// Reputation QA: reviews + reports after a trip, public profile/score, admin moderation.
// Data that gets sanctioned/accepted is always an account created here (never seed users).

const GW = 'http://localhost:8080/api/v1';
const KC = 'http://localhost:8180/realms/covoiturage/protocol/openid-connect/token';
const SEED = {
  driverId: 'de52fb30-f034-4d55-96f5-2c3b86418106',
  passenger1Id: '8ddb5244-d04c-420e-b966-85a536dd5cb5',
  tripFuture: '3967d2ff-a250-4783-8e38-4818c5cb08cb',
  tripCompleted: '7078350d-4373-4570-9e6c-1087404cc7d9',
  ghazela: '0ba62e3b-3a51-4a49-9227-aab529f1bb2b',
  tunis: 'fa8ee7ff-ce6b-4441-9afe-7cb946964c08',
};

type U = { id: string; email: string; name: string };
type Fixture = {
  tag: string;
  driverName: string;
  passenger1Name: string;
  x: U; // passenger of T1: reviews the driver
  v: U; // passenger of T1: gets reported / sanctioned
  y: U; // receives 12 reviews (pagination)
  n: U; // no reviews at all
  t1: string; // COMPLETED + recorded, driver1 + [x, v]
  t2: string; // COMPLETED, not recorded
};

// ---------- API helpers (setup + verification only) ----------
let api: APIRequestContext;
const tokens = new Map<string, string>();
async function token(username: string): Promise<string> {
  if (!tokens.has(username)) {
    const r = await api.post(KC, { form: { client_id: 'campusride-api', grant_type: 'password', username, password: PASSWORD } });
    expect(r.ok(), `token for ${username}`).toBeTruthy();
    tokens.set(username, (await r.json()).access_token);
  }
  return tokens.get(username)!;
}
async function call(username: string, method: string, path: string, data?: unknown) {
  const r = await api.fetch(GW + path, { method, data, headers: { Authorization: `Bearer ${await token(username)}` } });
  const text = await r.text();
  return { status: r.status(), body: text ? JSON.parse(text) : null };
}
async function ok(username: string, method: string, path: string, data?: unknown) {
  const r = await call(username, method, path, data);
  expect(r.status, `${method} ${path} -> ${JSON.stringify(r.body)}`).toBeLessThan(300);
  return r.body;
}
async function newUser(tag: string, who: string): Promise<U> {
  const email = `qa-rep-${who}-${tag}@campusride.test`;
  const u = await ok(USERS.admin, 'POST', '/users', { email, password: PASSWORD, firstName: `Rep${who.toUpperCase()}`, lastName: `QA${tag}` });
  return { id: u.id, email, name: `${u.firstName} ${u.lastName}` };
}
async function driverTrip(): Promise<string> {
  const date = new Date(Date.now() + 5 * 60_000).toISOString();
  const t = await ok(USERS.driver, 'POST', '/trips', { departureId: SEED.ghazela, arrivalId: SEED.tunis, date, places: 3, prix: 2 });
  return t.id;
}
async function bookConfirmed(u: U, tripId: string) {
  const b = await ok(u.email, 'POST', '/bookings', { tripId, passengerId: u.id, seats: 1 });
  await expect.poll(async () => (await ok(u.email, 'GET', `/bookings/${b.id}`)).status, { timeout: 45_000 }).toBe('CONFIRMED');
}
async function report(reportedUserId: string, description: string, tripId?: string) {
  return ok(USERS.driver, 'POST', '/reports', { reporterId: SEED.driverId, reportedUserId, tripId, reason: 'NO_SHOW', description });
}
async function nameOf(id: string) {
  const u = await ok(USERS.admin, 'GET', `/users/${id}`);
  return `${u.firstName} ${u.lastName}`;
}

// One fixture per `playwright test` run, shared across worker restarts (keyed by the runner pid).
const FIXTURE_FILE = join(tmpdir(), `campusride-rep-fixture-${process.ppid}.json`);
let F: Fixture;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  api = await request.newContext();
  if (existsSync(FIXTURE_FILE)) {
    F = JSON.parse(readFileSync(FIXTURE_FILE, 'utf8'));
    return;
  }
  const tag = String(Date.now());
  const [x, v, y, n] = [await newUser(tag, 'x'), await newUser(tag, 'v'), await newUser(tag, 'y'), await newUser(tag, 'n')];

  const t1 = await driverTrip();
  await bookConfirmed(x, t1);
  await bookConfirmed(v, t1);
  await ok(USERS.driver, 'PATCH', `/trips/${t1}`, { status: 'COMPLETED' });
  // Recorded by reputation from the trip.completed event
  await expect(async () => void (await ok(USERS.driver, 'GET', `/completed-trips/${t1}`))).toPass({ timeout: 15_000 });

  const t2 = await driverTrip();
  await ok(USERS.driver, 'PATCH', `/trips/${t2}`, { status: 'COMPLETED' });

  // 12 reviews received by y (driver1 as author) -> 2 pages of 10 on the profile.
  // ponytail: synthetic tripIds — reputation does not check them against TRIPS.
  for (let i = 0; i < 12; i++) {
    const tripId = `qa-rep-${tag}-${i}`;
    await ok(USERS.driver, 'POST', '/completed-trips', { tripId, driverId: SEED.driverId, passengerIds: [y.id], completedAt: new Date().toISOString() });
    await ok(USERS.driver, 'POST', '/reviews', { tripId, authorId: SEED.driverId, targetId: y.id, rating: (i % 5) + 1, comment: `Avis pagination ${i}` });
  }

  F = { tag, driverName: await nameOf(SEED.driverId), passenger1Name: await nameOf(SEED.passenger1Id), x, v, y, n, t1, t2 };
  writeFileSync(FIXTURE_FILE, JSON.stringify(F));
});

test.afterAll(async () => api?.dispose());

// ---------- UI helpers ----------
/** Records every mutating /api/ call the page sends. */
function mutations(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) sent.push(`${r.method()} ${r.url()}`);
  });
  return sent;
}
async function openTrip(page: Page, user: string, tripId: string) {
  const ct = page.waitForResponse((r) => r.url().includes(`/completed-trips/${tripId}`)).catch(() => null);
  await login(page, user, `/trips/${tripId}`);
  await expect(page.getByText('Terminé', { exact: true }).or(page.getByText('Publié', { exact: true })).first()).toBeVisible();
  return ct;
}
const feedback = (page: Page) => page.locator('app-trip-feedback');
const FEEDBACK_H = /Avis et signalements/;
async function singleH1(page: Page) {
  // closed <dialog>s hold their own h1 — only rendered ones count
  await expect(page.locator('h1:visible')).toHaveCount(1);
}
const longText = (n: number) => 'a'.repeat(n);

// ---------- 1. Visibility ----------
test.describe('1. feedback visibility', () => {
  test('not shown on a non-completed trip (TRIP_FUTURE)', async ({ page }) => {
    await login(page, USERS.passenger1, `/trips/${SEED.tripFuture}`);
    await expect(page.getByText('Publié', { exact: true }).or(page.getByText('Complet', { exact: true })).first()).toBeVisible();
    await expect(page.locator('app-trip-feedback')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: FEEDBACK_H })).toHaveCount(0);
  });

  test('COMPLETED trip without a completed-trips record shows the "not recorded yet" note', async ({ page }) => {
    await openTrip(page, USERS.driver, F.t2);
    await expect(feedback(page).getByText(/Les avis s'ouvriront dès que ce trajet sera enregistré comme terminé/)).toBeVisible();
    await expect(page.getByRole('heading', { name: FEEDBACK_H })).toHaveCount(0);
    await expect(page.getByRole('button', { name: "Publier l'avis" })).toHaveCount(0);
  });

  test('non-participant (passenger2) sees nothing on TRIP_COMPLETED', async ({ page }) => {
    const ct = await openTrip(page, USERS.passenger2, SEED.tripCompleted);
    expect((await ct)?.status()).toBe(200);
    await expect(feedback(page).getByText(/Chargement des avis/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: FEEDBACK_H })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Signaler un problème/ })).toHaveCount(0);
    await expect(page.getByRole('radio')).toHaveCount(0);
    await singleH1(page);
  });
});

// ---------- 2. Who reviews whom ----------
test.describe('2. who reviews whom', () => {
  test('passenger1 sees only the driver on TRIP_COMPLETED', async ({ page }) => {
    await openTrip(page, USERS.passenger1, SEED.tripCompleted);
    await expect(page.getByRole('heading', { name: FEEDBACK_H })).toBeVisible();
    const items = feedback(page).getByRole('heading', { level: 3 });
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(F.driverName);
    await expect(items.first()).toContainText('Conducteur');
    await expect(feedback(page).getByText(F.passenger1Name)).toHaveCount(0);
  });

  test('driver1 sees passenger1 (not himself) on TRIP_COMPLETED', async ({ page }) => {
    await openTrip(page, USERS.driver, SEED.tripCompleted);
    const items = feedback(page).getByRole('heading', { level: 3 });
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(F.passenger1Name);
    await expect(items.first()).toContainText('Passager');
  });

  test('on a 2-passenger trip: driver reviews both passengers, a passenger only the driver', async ({ page, browser }) => {
    await openTrip(page, USERS.driver, F.t1);
    await expect(feedback(page).getByRole('heading', { level: 3 })).toHaveCount(2);
    for (const u of [F.x, F.v]) {
      await expect(feedback(page).getByRole('form', { name: `Avis sur ${u.name}` }).or(
        feedback(page).getByRole('listitem').filter({ hasText: u.name }).getByText('Votre avis publié'),
      )).toBeVisible();
    }
    const p2 = await browser.newPage();
    await openTrip(p2, F.x.email, F.t1);
    const h3 = feedback(p2).getByRole('heading', { level: 3 });
    await expect(h3).toHaveCount(1);
    await expect(h3.first()).toContainText(F.driverName);
    await expect(feedback(p2).getByText(F.v.name)).toHaveCount(0);
    await p2.close();
  });
});

// ---------- 3 + 4. Review form ----------
async function driverReviewByX() {
  const page = await ok(USERS.admin, 'GET', `/users/${SEED.driverId}/reviews?size=200`);
  return (page.content as any[]).find((r) => r.authorId === F.x.id && r.tripId === F.t1) ?? null;
}

test.describe('3-4. review form', () => {
  test('validation, keyboard stars, optimistic publish + persisted', async ({ page }) => {
    const existing = await driverReviewByX();
    if (existing) await ok(USERS.admin, 'DELETE', `/reviews/${existing.id}`); // re-run safety
    const sent = mutations(page);
    await openTrip(page, F.x.email, F.t1);
    const form = page.getByRole('form', { name: `Avis sur ${F.driverName}` });
    await expect(form).toBeVisible();

    // fieldset/legend
    const group = form.getByRole('group', { name: 'Note (obligatoire)' });
    await expect(group).toBeVisible();
    // no aria-invalid before interaction
    await expect(form.getByRole('radio', { name: '1 étoile' })).not.toHaveAttribute('aria-invalid', 'true');

    // no rating -> blocked, no POST
    await form.getByRole('button', { name: "Publier l'avis" }).click();
    await expect(form.getByText('Ce champ est obligatoire.')).toBeVisible();
    await expect(form.getByRole('radio', { name: '1 étoile' })).toHaveAttribute('aria-invalid', 'true');
    expect(sent.filter((s) => s.includes('/reviews'))).toEqual([]);

    // comment > 1000 chars is limited, counter visible
    const comment = form.getByLabel('Commentaire (facultatif)');
    await comment.fill(longText(1005));
    const len = (await comment.inputValue()).length;
    if (len > 1000) {
      // not truncated: must be flagged + blocked
      await form.getByRole('button', { name: "Publier l'avis" }).click();
      await expect(form.getByText('Au plus 1000 caractères.')).toBeVisible();
      expect(sent.filter((s) => s.includes('/reviews'))).toEqual([]);
    } else {
      await expect(form.getByText('1000/1000 caractères')).toBeVisible();
    }

    // keyboard: arrows move through the stars
    await form.getByRole('radio', { name: '1 étoile' }).focus();
    await page.keyboard.press('Space');
    await expect(form.getByRole('radio', { name: '1 étoile' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(form.getByRole('radio', { name: '4 étoiles' })).toBeChecked();
    await expect(form.getByRole('radio', { name: '4 étoiles' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(form.getByRole('radio', { name: '3 étoiles' })).toBeChecked();
    await page.keyboard.press('ArrowRight');

    const text = `Très bon conducteur ${F.tag}`;
    await comment.fill(text);
    await expect(form.getByText(`${text.length}/1000 caractères`)).toBeVisible();
    const post = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/reviews'));
    await form.getByRole('button', { name: "Publier l'avis" }).click();
    // optimistic: shown straight away
    const card = feedback(page).getByRole('listitem').filter({ hasText: F.driverName });
    await expect(card.getByText('Votre avis publié')).toBeVisible();
    await expect(card.getByText('4 sur 5')).toBeVisible();
    await expect(card.getByText(text)).toBeVisible();
    const body = (await post).postDataJSON();
    expect(body).toMatchObject({ tripId: F.t1, authorId: F.x.id, targetId: SEED.driverId, rating: 4, comment: text });
    await expect(page.getByText('Avis publié.')).toBeVisible();
    await expect.poll(async () => (await driverReviewByX())?.rating).toBe(4);
  });

  test('duplicate: existing review shown after reload; edit (PUT), delete, re-submit', async ({ page }) => {
    if (!(await driverReviewByX()))
      await ok(F.x.email, 'POST', '/reviews', { tripId: F.t1, authorId: F.x.id, targetId: SEED.driverId, rating: 4, comment: 'seed' });
    page.on('dialog', (d) => d.accept());
    await openTrip(page, F.x.email, F.t1);
    const card = feedback(page).getByRole('listitem').filter({ hasText: F.driverName });
    await expect(card.getByText('Votre avis publié')).toBeVisible();
    await expect(card.getByRole('button', { name: "Publier l'avis" })).toHaveCount(0);

    // edit
    await card.getByRole('button', { name: 'Modifier' }).click();
    await expect(card.getByRole('radio', { name: '4 étoiles' })).toBeChecked();
    await expect(card.getByRole('radio', { name: '4 étoiles' })).toBeFocused();
    await card.getByText('2 étoiles').click();
    await card.getByLabel('Commentaire (facultatif)').fill(`Modifié ${F.tag}`);
    const put = page.waitForRequest((r) => r.method() === 'PUT' && /\/api\/v1\/reviews\/[\w-]+$/.test(r.url()));
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    expect((await put).postDataJSON()).toMatchObject({ rating: 2, comment: `Modifié ${F.tag}` });
    await expect(card.getByText('2 sur 5')).toBeVisible();
    await expect(card.getByText(`Modifié ${F.tag}`)).toBeVisible();
    await expect(page.getByText('Avis modifié.')).toBeVisible();
    await expect.poll(async () => (await driverReviewByX())?.rating).toBe(2);

    // delete (confirm) -> form comes back
    const del = page.waitForRequest((r) => r.method() === 'DELETE' && r.url().includes('/api/v1/reviews/'));
    await card.getByRole('button', { name: 'Supprimer' }).click();
    await del;
    await expect(card.getByRole('button', { name: "Publier l'avis" })).toBeVisible();
    await expect(page.getByText('Avis supprimé.')).toBeVisible();
    await expect.poll(async () => await driverReviewByX()).toBeNull();

    // final review stays in place
    await card.getByText('5 étoiles').click();
    await card.getByLabel('Commentaire (facultatif)').fill(`Avis final ${F.tag}`);
    await card.getByRole('button', { name: "Publier l'avis" }).click();
    await expect(card.getByText('5 sur 5')).toBeVisible();
    await expect.poll(async () => (await driverReviewByX())?.rating).toBe(5);
    await page.reload();
    await expect(card.getByText(`Avis final ${F.tag}`)).toBeVisible();
  });
});

// ---------- 5. Report dialog ----------
test.describe('5. report dialog', () => {
  test('focus, Esc, return focus, validation, 2000-char limit, submit', async ({ page }) => {
    const sent = mutations(page);
    await openTrip(page, USERS.driver, F.t1);
    const trigger = feedback(page).getByRole('button', { name: `Signaler un problème concernant ${F.v.name}` });
    await trigger.click();
    const dlg = page.getByRole('dialog', { name: `Signaler ${F.v.name}` });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel('Motif')).toBeFocused();

    // Esc closes, focus returns to the trigger
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(trigger).toBeFocused();

    // focus trap: tabbing never leaves the dialog for page content
    await trigger.click();
    await expect(dlg).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => {
        const a = document.activeElement;
        return !a || a === document.body || !!a.closest('dialog[open]');
      });
      expect(inside, `focus escaped the dialog after ${i + 1} Tab`).toBe(true);
    }

    // reason required: nothing sent
    await dlg.getByRole('button', { name: 'Envoyer le signalement' }).click();
    await expect(dlg.getByText('Ce champ est obligatoire.')).toBeVisible();
    await expect(dlg.getByLabel('Motif')).toHaveAttribute('aria-invalid', 'true');
    expect(sent.filter((s) => s.includes('/reports'))).toEqual([]);

    // description limited to 2000
    const desc = dlg.getByLabel('Description (facultatif)');
    await desc.fill(longText(2005));
    const len = (await desc.inputValue()).length;
    if (len > 2000) {
      await dlg.getByLabel('Motif').selectOption({ label: 'Conduite dangereuse' });
      await dlg.getByRole('button', { name: 'Envoyer le signalement' }).click();
      await expect(dlg.getByText('Au plus 2000 caractères.')).toBeVisible();
      expect(sent.filter((s) => s.includes('/reports'))).toEqual([]);
    } else {
      await expect(dlg.getByText('2000/2000 caractères')).toBeVisible();
    }

    // valid submit
    const description = `QA-REP-${F.tag} dialog`;
    await dlg.getByLabel('Motif').selectOption({ label: 'Conduite dangereuse' });
    await desc.fill(description);
    const post = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/reports'));
    await dlg.getByRole('button', { name: 'Envoyer le signalement' }).click();
    expect((await post).postDataJSON()).toMatchObject({
      reporterId: SEED.driverId, reportedUserId: F.v.id, tripId: F.t1, reason: 'DANGEROUS_DRIVING', description,
    });
    await expect(dlg).toBeHidden();
    await expect(page.getByText(/Signalement envoyé/)).toBeVisible();
    const list = await ok(USERS.admin, 'GET', '/reports?size=100');
    const created = (list.content as any[]).find((r) => r.description === description);
    expect(created).toMatchObject({ reportedUserId: F.v.id, status: 'PENDING', reason: 'DANGEROUS_DRIVING' });
  });
});

// ---------- 6. Public profile ----------
test.describe('6. public profile', () => {
  test('driver1: score matches API, received reviews show author names', async ({ page }) => {
    const score = await ok(USERS.admin, 'GET', `/users/${SEED.driverId}/score`);
    await login(page, USERS.passenger1, `/users/${SEED.driverId}`);
    await expect(page.getByRole('heading', { level: 1, name: F.driverName })).toBeVisible();
    await singleH1(page);
    const dd = (label: string) => page.locator('dt', { hasText: label }).locator('+ dd');
    await expect(dd('Avis reçus')).toHaveText(String(score.reviewCount));
    await expect(dd('Note moyenne')).toHaveText(`${score.averageRating.toFixed(1)} / 5`);
    await expect(dd('Score de confiance')).toHaveText(`${score.trustScore.toFixed(1)} / 5`);
    await expect(dd('Signalements validés')).toHaveText(String(score.validatedReports));
    const reviews = page.getByRole('region', { name: 'Avis reçus' });
    await expect(reviews.getByRole('link', { name: F.x.name })).toBeVisible();
    await expect(reviews.getByText(/Chargement…/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Mes sanctions' })).toHaveCount(0);
  });

  test('pagination of received reviews', async ({ page }) => {
    await login(page, USERS.passenger1, `/users/${F.y.id}`);
    const reviews = page.getByRole('region', { name: 'Avis reçus' });
    await expect(reviews.getByRole('listitem')).toHaveCount(10);
    await expect(reviews.getByRole('link', { name: F.driverName }).first()).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Pagination des avis' });
    await expect(nav.getByText('Page 1 sur 2')).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Précédent' })).toBeDisabled();
    await nav.getByRole('button', { name: 'Suivant' }).click();
    await expect(nav.getByText('Page 2 sur 2')).toBeVisible();
    await expect(reviews.getByRole('listitem')).toHaveCount(2);
    await expect(reviews.getByText('Avis pagination 0', { exact: true })).toBeVisible(); // oldest on last page
    await expect(page.getByRole('heading', { name: 'Avis reçus' })).toBeFocused();
    await expect(nav.getByRole('button', { name: 'Suivant' })).toBeDisabled();
  });

  test('user with no reviews shows "Pas encore d\'avis"', async ({ page }) => {
    await login(page, USERS.passenger1, `/users/${F.n.id}`);
    await expect(page.getByRole('heading', { level: 1, name: F.n.name })).toBeVisible();
    await expect(page.getByText("Pas encore d'avis.")).toBeVisible();
    await expect(page.getByText('Aucun avis pour le moment.')).toBeVisible();
  });

  test('own profile shows the sanctions section', async ({ page }) => {
    await login(page, F.n.email, `/users/${F.n.id}`);
    await expect(page.getByRole('heading', { name: 'Mes sanctions' })).toBeVisible();
    await expect(page.getByText('Aucune sanction.')).toBeVisible();
  });
});

// ---------- 7. Admin moderation ----------
test.describe('7. admin /admin/reports', () => {
  test('non-admin is kept out of /admin/reports', async ({ page }) => {
    await login(page, USERS.passenger2, '/admin/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Signalements' })).toHaveCount(0);
  });

  test('status filter', async ({ page }) => {
    await report(F.v.id, `QA-REP-${F.tag} filter`, F.t1);
    await login(page, USERS.admin, '/admin/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Signalements' })).toBeVisible();
    await singleH1(page);
    const items = page.getByRole('listitem');
    await expect(items.first()).toBeVisible();
    const req = page.waitForRequest((r) => r.url().includes('/api/v1/reports') && r.url().includes('status=PENDING'));
    await page.getByLabel('Statut').selectOption({ label: 'En attente' });
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await req;
    await expect(page.getByText(`QA-REP-${F.tag} filter`)).toBeVisible();
    const n = await items.count();
    for (let i = 0; i < n; i++) await expect(items.nth(i)).toContainText('En attente');

    await page.getByLabel('Statut').selectOption({ label: 'Rejeté' });
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await expect(page.getByText(`QA-REP-${F.tag} filter`)).toHaveCount(0);
  });

  test('PENDING -> UNDER_REVIEW -> ACCEPTED with SUSPENSION (validated), score increments', async ({ page }) => {
    const description = `QA-REP-${F.tag} accept ${Date.now()}`;
    const r = await report(F.v.id, description, F.t1);
    const before = await call(USERS.admin, 'GET', `/users/${F.v.id}/score`);
    const prevValidated = before.status === 200 ? before.body.validatedReports : 0;
    const sent = mutations(page);

    await login(page, USERS.admin, '/admin/reports');
    const item = page.getByRole('listitem').filter({ hasText: description });
    await expect(item).toContainText('En attente');
    await item.getByRole('button', { name: 'Prendre en charge' }).click();
    await expect(item).toContainText("En cours d'examen");
    await expect(item.getByRole('button', { name: 'Prendre en charge' })).toHaveCount(0);

    const acceptBtn = item.getByRole('button', { name: 'Accepter…' });
    await acceptBtn.click();
    const dlg = page.getByRole('dialog', { name: 'Accepter le signalement' });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByLabel('Sanction (facultative)')).toBeFocused();
    // Esc closes, focus back on the trigger
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(acceptBtn).toBeFocused();
    await acceptBtn.click();
    await expect(dlg).toBeVisible();

    await dlg.getByLabel('Sanction (facultative)').selectOption({ label: 'Suspension' });
    const end = dlg.getByLabel('Fin de la suspension');
    await expect(end).toBeVisible();
    const nPatch = sent.filter((s) => s.startsWith('PATCH')).length; // the UNDER_REVIEW one

    // no end date -> blocked
    await dlg.getByRole('button', { name: 'Accepter', exact: true }).click();
    await expect(dlg.getByText('Ce champ est obligatoire.')).toBeVisible();
    await expect(end).toHaveAttribute('aria-invalid', 'true');
    expect(sent.filter((s) => s.startsWith('PATCH')).length).toBe(nPatch);

    // past end date -> blocked
    await end.fill('2020-01-01T10:00');
    await dlg.getByRole('button', { name: 'Accepter', exact: true }).click();
    await expect(dlg.getByText('La date doit être dans le futur.')).toBeVisible();
    expect(sent.filter((s) => s.startsWith('PATCH')).length).toBe(nPatch);

    // valid
    const future = new Date(Date.now() + 7 * 86_400_000);
    const local = new Date(future.getTime() - future.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    await end.fill(local);
    await dlg.getByLabel('Motif de la sanction (facultatif)').fill(`QA suspension ${F.tag}`);
    const patch = page.waitForRequest((q) => q.method() === 'PATCH' && q.url().endsWith(`/reports/${r.id}`));
    await dlg.getByRole('button', { name: 'Accepter', exact: true }).click();
    const body = (await patch).postDataJSON();
    expect(body).toMatchObject({ status: 'ACCEPTED', sanction: { type: 'SUSPENSION', reason: `QA suspension ${F.tag}` } });
    expect(Date.parse(body.sanction.endDate)).toBeGreaterThan(Date.now());
    await expect(dlg).toBeHidden();
    await expect(item).toContainText('Accepté');
    await expect(item.getByRole('button')).toHaveCount(0); // decided: no actions, no delete

    const after = await ok(USERS.admin, 'GET', `/users/${F.v.id}/score`);
    expect(after.validatedReports).toBe(prevValidated + 1);
    const sanctions = await ok(USERS.admin, 'GET', `/users/${F.v.id}/sanctions`);
    expect((sanctions as any[]).some((s) => s.reportId === r.id && s.type === 'SUSPENSION')).toBe(true);
  });

  test('reject a report; decided report shows no actions', async ({ page }) => {
    const description = `QA-REP-${F.tag} reject ${Date.now()}`;
    const r = await report(F.v.id, description, F.t1);
    page.on('dialog', (d) => d.accept());
    await login(page, USERS.admin, '/admin/reports');
    const item = page.getByRole('listitem').filter({ hasText: description });
    const patch = page.waitForRequest((q) => q.method() === 'PATCH' && q.url().endsWith(`/reports/${r.id}`));
    await item.getByRole('button', { name: 'Rejeter' }).click();
    expect((await patch).postDataJSON()).toMatchObject({ status: 'REJECTED' });
    await expect(item).toContainText('Rejeté');
    await expect(item.getByRole('button', { name: /Prendre en charge|Accepter|Rejeter/ })).toHaveCount(0);
    expect((await ok(USERS.admin, 'GET', `/reports/${r.id}`)).status).toBe('REJECTED');
    // Brief: a decided report shows no actions. The UI still offers "Supprimer" on REJECTED.
    await expect(item.getByRole('button', { name: 'Supprimer' }), 'decided (REJECTED) report should show no actions').toHaveCount(0);
  });

  test('delete a PENDING report', async ({ page }) => {
    const description = `QA-REP-${F.tag} delete ${Date.now()}`;
    const r = await report(F.v.id, description, F.t1);
    page.on('dialog', (d) => d.accept());
    await login(page, USERS.admin, '/admin/reports');
    const item = page.getByRole('listitem').filter({ hasText: description });
    await expect(item).toContainText('En attente');
    const del = page.waitForRequest((q) => q.method() === 'DELETE' && q.url().endsWith(`/reports/${r.id}`));
    await item.getByRole('button', { name: 'Supprimer' }).click();
    await del;
    await expect(page.getByText('Signalement supprimé.')).toBeVisible();
    await expect(item).toHaveCount(0);
    expect((await call(USERS.admin, 'GET', `/reports/${r.id}`)).status).toBe(404);
  });

  test('sanctioned user sees the suspension on their own profile', async ({ page }) => {
    const sanctions = await ok(USERS.admin, 'GET', `/users/${F.v.id}/sanctions`);
    test.skip(!(sanctions as any[]).length, 'needs the ACCEPTED+SUSPENSION test to have run');
    await login(page, F.v.email, `/users/${F.v.id}`);
    const section = page.getByRole('region', { name: 'Mes sanctions' });
    await expect(section.getByText('Suspension')).toBeVisible();
    await expect(section.getByText(/jusqu'au/).first()).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Signalements validés' }).locator('+ dd')).not.toHaveText('0');
  });
});
