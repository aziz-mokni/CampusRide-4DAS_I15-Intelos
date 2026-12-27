import { Page, Request, expect, test } from '@playwright/test';
import { PASSWORD, USERS, login } from './support';

/**
 * Bookings QA: booking saga on the trip detail, /bookings list, payment, cancellation.
 * Every test creates its own trip (as driver1) and its own passenger accounts (via admin1),
 * so the spec is re-runnable and never touches the seed trips' seats.
 */

const KC = 'http://localhost:8180/realms/covoiturage/protocol/openid-connect/token';
const GW = 'http://localhost:8080/api/v1';
const LOC = { ghazela: '0ba62e3b-3a51-4a49-9227-aab529f1bb2b', tunis: 'fa8ee7ff-ce6b-4441-9afe-7cb946964c08' };
const PRICE = 7.5;
const fmt = (n: number) => n.toLocaleString('fr-TN', { style: 'currency', currency: 'TND', minimumFractionDigits: Number.isInteger(n) ? 0 : 3 });

// ---------- gateway helpers (state setup / verification only) ----------
const tokens = new Map<string, { t: string; exp: number }>();
async function token(username: string): Promise<string> {
  const c = tokens.get(username);
  if (c && c.exp > Date.now()) return c.t;
  const res = await fetch(KC, {
    method: 'POST',
    body: new URLSearchParams({ client_id: 'campusride-api', grant_type: 'password', username, password: PASSWORD }),
  });
  expect(res.ok, `token for ${username}`).toBeTruthy();
  const j = await res.json();
  tokens.set(username, { t: j.access_token, exp: Date.now() + (j.expires_in - 30) * 1000 });
  return j.access_token;
}
async function api<T = any>(user: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(GW + path, {
    method,
    headers: { Authorization: `Bearer ${await token(user)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

let seq = 0;
/** A fresh account with a USERS profile (admin-created), so it has no bookings. */
async function newUser(): Promise<{ email: string; id: string }> {
  const email = `qa-bk-${Date.now()}-${++seq}@campusride.test`;
  const r = await api(USERS.admin, 'POST', '/users', { email, password: PASSWORD, firstName: 'Qa', lastName: `Booker${seq}` });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { email, id: r.body.id };
}

async function newTrip(places: number, prix = PRICE): Promise<any> {
  // Spread over the future so nothing collides with other agents' or earlier runs' trips.
  const date = new Date(Date.now() + 4 * 86400_000 + Math.floor(Math.random() * 3 * 86400_000));
  date.setUTCSeconds(0, 0);
  const r = await api(USERS.driver, 'POST', '/trips', { departureId: LOC.ghazela, arrivalId: LOC.tunis, date: date.toISOString(), places, prix });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}
const getTrip = async (id: string) => (await api(USERS.driver, 'GET', `/trips/${id}`)).body;

async function waitBooking(user: string, id: string, until = (s: string) => s !== 'PENDING'): Promise<any> {
  for (let i = 0; i < 30; i++) {
    const b = (await api(user, 'GET', `/bookings/${id}`)).body;
    if (until(b.status)) return b;
    await new Promise((r) => setTimeout(r, 1000)); // saga polling
  }
  throw new Error(`booking ${id} still not in expected state`);
}
async function bookApi(user: { email: string; id: string }, tripId: string, seats: number): Promise<any> {
  const r = await api(user.email, 'POST', '/bookings', { tripId, passengerId: user.id, seats });
  expect(r.status, JSON.stringify(r.body)).toBe(202);
  return waitBooking(user.email, r.body.id);
}
async function waitTripPlaces(id: string, places: number): Promise<any> {
  let t: any;
  for (let i = 0; i < 20; i++) {
    t = await getTrip(id);
    if (t.places === places) return t;
    await new Promise((r) => setTimeout(r, 1000)); // saga polling
  }
  return t;
}

/** Records every mutating /api/ request the page sends. */
function mutations(page: Page): Request[] {
  const sent: Request[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && r.method() !== 'GET') sent.push(r);
  });
  return sent;
}

const toasts = (page: Page) => page.getByRole('region', { name: 'Annonces' });
const panel = (page: Page) => page.getByRole('region', { name: 'Réserver', exact: true });
const seatsInput = (page: Page) => panel(page).getByRole('spinbutton', { name: /Nombre de places/ });

// ===================================================================================

test.describe('booking panel on trip detail', () => {
  test('seat validation blocks invalid values, total follows seats', async ({ page }) => {
    const trip = await newTrip(3);
    const u = await newUser();
    await login(page, u.email, `/trips/${trip.id}`);
    const sent = mutations(page);

    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const seats = seatsInput(page);
    await expect(seats).toBeVisible();
    await expect(seats).not.toHaveAttribute('aria-invalid', 'true'); // no error before interaction
    await expect(panel(page).getByText(`3 place(s) disponible(s) · ${fmt(PRICE)} par place`)).toBeVisible();
    await expect(panel(page).getByText(`Total : ${fmt(PRICE)}`)).toBeVisible();

    const submit = panel(page).getByRole('button', { name: 'Réserver' });
    const cases: [string, RegExp][] = [
      ['0', /valeur minimale est 1/],
      ['-1', /valeur minimale est 1/],
      ['1.5', /Format invalide/],
      ['4', /valeur maximale est 3/],
      ['', /obligatoire/],
    ];
    for (const [v, msg] of cases) {
      await seats.fill(v);
      await submit.click();
      await expect(seats, `seats=${v}`).toHaveAttribute('aria-invalid', 'true');
      await expect(panel(page).locator('#seats-err'), `seats=${v}`).toHaveText(msg);
      await expect(seats, 'focus returns to the field').toBeFocused();
    }
    expect(sent.map((r) => `${r.method()} ${r.url()}`), 'no request for invalid seats').toEqual([]);

    await seats.fill('2');
    await expect(panel(page).getByText(`Total : ${fmt(2 * PRICE)}`)).toBeVisible();
    await expect(seats).not.toHaveAttribute('aria-invalid', 'true');
    await expect(panel(page).locator('#seats-err')).toHaveText('');
  });

  test('valid booking: pending, saga confirms, reload shows the booking, places decrease', async ({ page }) => {
    const trip = await newTrip(3);
    const u = await newUser();
    await login(page, u.email, `/trips/${trip.id}`);
    const sent = mutations(page);

    const status = panel(page).getByRole('status');
    await expect(status).toBeAttached(); // live region present before anything happens
    await seatsInput(page).fill('2');
    await panel(page).getByRole('button', { name: 'Réserver' }).click();

    await expect(status).toContainText('En attente de confirmation');
    await expect(status).toContainText(`Réservation confirmée : 2 place(s), total ${fmt(2 * PRICE)}`, { timeout: 30_000 });
    await expect(toasts(page).getByText(`Réservation confirmée : 2 place(s), ${fmt(2 * PRICE)}.`)).toBeVisible();
    await expect(panel(page).getByRole('link', { name: 'Gérer mes réservations' })).toHaveAttribute('href', '/bookings');
    await expect(seatsInput(page)).toHaveCount(0);

    const posts = sent.filter((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/bookings'));
    expect(posts).toHaveLength(1);
    expect(posts[0].postDataJSON()).toEqual({ tripId: trip.id, passengerId: u.id, seats: 2 });

    expect((await waitTripPlaces(trip.id, 1)).places, 'API: places 3 -> 1').toBe(1);

    await page.reload();
    await expect(panel(page).getByRole('status')).toContainText('Réservation confirmée : 2 place(s)');
    await expect(seatsInput(page)).toHaveCount(0);
    await expect(page.locator('dt', { hasText: 'Places restantes' }).locator('xpath=following-sibling::dd[1]')).toHaveText('1');
  });

  test('last seats taken: trip FULL, other user sees it is not open, booker still sees their booking', async ({ page }) => {
    const trip = await newTrip(2);
    const a = await newUser();
    const b = await newUser();
    const booked = await bookApi(a, trip.id, 2);
    expect(booked.status).toBe('CONFIRMED');
    const t = await waitTripPlaces(trip.id, 0);
    expect(t.status, 'API: trip becomes FULL').toBe('FULL');

    await login(page, b.email, `/trips/${trip.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('→');
    await expect(seatsInput(page)).toHaveCount(0);
    await expect(page.getByText("Ce trajet n'est pas ouvert à la réservation.")).toBeVisible();
  });

  test('booker of the last seats still sees their booking on the FULL trip', async ({ page }) => {
    const trip = await newTrip(1);
    const a = await newUser();
    expect((await bookApi(a, trip.id, 1)).status).toBe('CONFIRMED');
    await waitTripPlaces(trip.id, 0);
    await login(page, a.email, `/trips/${trip.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('→');
    await expect(page.getByText(/Réservation confirmée : 1 place\(s\)/)).toBeVisible();
  });

  test('saga rejection: seats taken meanwhile -> REJECTED toast, form comes back', async ({ page }) => {
    const trip = await newTrip(2);
    const racer = await newUser();
    const u = await newUser();
    await login(page, u.email, `/trips/${trip.id}`);
    await expect(seatsInput(page)).toBeVisible(); // page still believes 2 places are free

    expect((await bookApi(racer, trip.id, 2)).status).toBe('CONFIRMED'); // racer wins
    await waitTripPlaces(trip.id, 0);

    await seatsInput(page).fill('2');
    await panel(page).getByRole('button', { name: 'Réserver' }).click();
    await expect(panel(page).getByRole('status')).toContainText('En attente de confirmation');
    await expect(toasts(page).getByText('Réservation refusée : plus assez de places disponibles.')).toBeVisible({ timeout: 30_000 });
    await expect(seatsInput(page)).toBeVisible(); // retry possible
    await expect(panel(page).getByRole('status')).toHaveText('');

    const mine = (await api(u.email, 'GET', `/bookings/me?passengerId=${u.id}`)).body;
    expect(mine.map((x: any) => x.status)).toEqual(['REJECTED']);
  });

  test('driver does not get the booking panel on their own trip', async ({ page }) => {
    const trip = await newTrip(2);
    await login(page, USERS.driver, `/trips/${trip.id}`);
    await expect(page.getByRole('heading', { name: 'Gérer le trajet' })).toBeVisible();
    await expect(page.getByText('(vous)')).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole('spinbutton', { name: /Nombre de places/ })).toHaveCount(0);
  });
});

// ===================================================================================

test.describe('/bookings', () => {
  test('fresh account: skeleton while loading, then empty state', async ({ page }) => {
    const u = await newUser();
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('[aria-busy="true"] z-skeleton')) (window as any).__sawSkeleton = true;
      }).observe(document, { childList: true, subtree: true });
    });
    await login(page, u.email, '/bookings');
    await expect(page.getByRole('heading', { level: 1, name: 'Mes réservations' })).toBeVisible();
    await expect(page.getByText('Aucune réservation')).toBeVisible();
    await expect(page.getByText("Vous n'avez encore réservé aucun trajet.")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Trouver un trajet' })).toHaveAttribute('href', '/trips');
    expect(await page.evaluate(() => (window as any).__sawSkeleton), 'skeleton shown while loading').toBe(true);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });

  test('list: route + date link, sections, status badges', async ({ page }) => {
    const trip = await newTrip(3);
    const trip2 = await newTrip(3);
    const u = await newUser();
    const active = await bookApi(u, trip.id, 1);
    const old = await bookApi(u, trip2.id, 2);
    expect(active.status).toBe('CONFIRMED');
    expect((await api(u.email, 'DELETE', `/bookings/${old.id}`)).status).toBe(204);

    await login(page, u.email, '/bookings');
    const up = page.getByRole('region', { name: /À venir \(1\)/ });
    const past = page.getByRole('region', { name: /Passées et clôturées \(1\)/ });
    await expect(up).toBeVisible();
    await expect(past).toBeVisible();

    const link = up.getByRole('link', { name: 'ESPRIT Ghazela (Ariana) → Centre-ville (Tunis)' });
    await expect(link).toHaveAttribute('href', `/trips/${trip.id}`);
    await expect(up.getByText(`1 place(s) · ${fmt(PRICE)}`)).toBeVisible();
    await expect(up.getByText(/\d{4} à? ?\d{1,2}:\d{2}/).first()).toBeVisible(); // trip date rendered
    await expect(up.getByText('Confirmée', { exact: true })).toBeVisible();
    await expect(up.getByText('Non payé')).toBeVisible();
    await expect(up.getByRole('button', { name: `Payer ${fmt(PRICE)}` })).toBeVisible();
    await expect(up.getByRole('button', { name: 'Annuler' })).toBeVisible();

    await expect(past.getByRole('link')).toHaveAttribute('href', `/trips/${trip2.id}`);
    await expect(past.getByText('Annulée', { exact: true })).toBeVisible();
    await expect(past.getByRole('button')).toHaveCount(0);

    await link.click();
    await expect(page).toHaveURL(new RegExp(`/trips/${trip.id}$`));
  });

  test('payment: radio group, no method blocked, CARD pays, not offered again', async ({ page }) => {
    const trip = await newTrip(2);
    const u = await newUser();
    const b = await bookApi(u, trip.id, 2);
    await login(page, u.email, '/bookings');
    const sent = mutations(page);

    const payBtn = page.getByRole('button', { name: `Payer ${fmt(2 * PRICE)}` });
    await payBtn.click();
    const dlg = page.getByRole('dialog', { name: `Payer ${fmt(2 * PRICE)}` });
    await expect(dlg).toBeVisible();
    const group = dlg.getByRole('group', { name: /Mode de paiement/ });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio')).toHaveCount(2);
    await expect(group.getByRole('radio', { name: /Espèces/ })).not.toBeChecked();

    await dlg.getByRole('button', { name: 'Confirmer le paiement' }).click();
    await expect(dlg.locator('#method-err')).toHaveText(/obligatoire/);
    await expect(group.getByRole('radio', { name: /Espèces/ })).toBeFocused();
    await expect(group.getByRole('radio', { name: /Espèces/ })).toHaveAttribute('aria-invalid', 'true');
    expect(sent, 'no payment request without method').toHaveLength(0);

    // Esc closes the dialog (native <dialog>).
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await payBtn.click();
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#method-err'), 'form reset on reopen').toHaveText('');

    await group.getByRole('radio', { name: 'Carte bancaire' }).check();
    await dlg.getByRole('button', { name: 'Confirmer le paiement' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText('Paiement payé (carte)')).toBeVisible();
    await expect(toasts(page).getByText(`Paiement de ${fmt(2 * PRICE)} enregistré (carte).`)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Payer/ })).toHaveCount(0);
    await expect(page.locator(`#bk-${b.id}`), 'focus moves to the row heading').toBeFocused();
    expect(sent.filter((r) => r.method() === 'POST').map((r) => r.postDataJSON())).toEqual([{ method: 'CARD' }]);

    const p = await api(u.email, 'GET', `/bookings/${b.id}/payment`);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ bookingId: b.id, amount: 2 * PRICE, method: 'CARD', status: 'COMPLETED' });

    await page.reload();
    await expect(page.getByText('Paiement payé (carte)')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Payer/ })).toHaveCount(0);
  });

  test('cancel paid booking: Esc aborts, confirm mentions refund, optimistic CANCELLED, refund + seats released', async ({ page }) => {
    const trip = await newTrip(3);
    const u = await newUser();
    const b = await bookApi(u, trip.id, 2);
    await waitTripPlaces(trip.id, 1);
    expect((await api(u.email, 'POST', `/bookings/${b.id}/payment`, { method: 'CARD' })).status).toBe(201);

    await login(page, u.email, '/bookings');
    const sent = mutations(page);
    const cancelBtn = page.getByRole('button', { name: 'Annuler', exact: true });
    await expect(page.getByText('Paiement payé (carte)')).toBeVisible();

    // Abort with Esc: no DELETE, focus back on the trigger.
    await cancelBtn.click();
    const dlg = page.getByRole('dialog', { name: 'Annuler cette réservation ?' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(`Votre paiement de ${fmt(2 * PRICE)} sera remboursé.`);
    await expect(dlg.getByRole('button', { name: 'Garder la réservation' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(cancelBtn).toBeFocused();
    await expect(page.getByText('Confirmée', { exact: true })).toBeVisible();
    expect(sent, 'Esc sends nothing').toHaveLength(0);

    // "Garder" also aborts.
    await cancelBtn.click();
    await dlg.getByRole('button', { name: 'Garder la réservation' }).click();
    await expect(dlg).toBeHidden();
    expect(sent).toHaveLength(0);

    await cancelBtn.click();
    await dlg.getByRole('button', { name: 'Annuler la réservation' }).click();
    await expect(page.getByText('Annulée', { exact: true })).toBeVisible();
    await expect(page.getByText('Paiement remboursé (carte)')).toBeVisible();
    await expect(page.locator(`#bk-${b.id}`)).toBeFocused();
    await expect(toasts(page).getByText(`Réservation annulée. ${fmt(2 * PRICE)} vous seront remboursés.`)).toBeVisible();
    expect(sent.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([`DELETE /api/v1/bookings/${b.id}`]);

    expect((await api(u.email, 'GET', `/bookings/${b.id}`)).body.status).toBe('CANCELLED');
    expect((await api(u.email, 'GET', `/bookings/${b.id}/payment`)).body.status).toBe('REFUNDED');
    expect((await waitTripPlaces(trip.id, 3)).places, 'saga releases the seats').toBe(3);

    await page.reload();
    await expect(page.getByRole('region', { name: /Passées et clôturées \(1\)/ }).getByText('Annulée', { exact: true })).toBeVisible();
  });

  test('cancel conflict (already cancelled server-side): 409 -> rollback + error toast + reload', async ({ page }) => {
    const trip = await newTrip(2);
    const u = await newUser();
    const b = await bookApi(u, trip.id, 1);
    await login(page, u.email, '/bookings');
    await expect(page.getByText('Confirmée', { exact: true })).toBeVisible();

    expect((await api(u.email, 'DELETE', `/bookings/${b.id}`)).status).toBe(204); // stale UI now
    const listReloads: string[] = [];
    page.on('request', (r) => r.url().includes('/bookings/me') && listReloads.push(r.url()));

    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    const del = page.waitForResponse((r) => r.request().method() === 'DELETE');
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler la réservation' }).click();
    expect((await del).status()).toBe(409);
    await expect(toasts(page).getByText(/Annulation impossible : Cette réservation ne peut plus être annulée/)).toBeVisible();
    await expect.poll(() => listReloads.length, 'list reloads after 409').toBeGreaterThan(0);
    await expect(page.getByRole('region', { name: /Passées et clôturées/ }).getByText('Annulée', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toHaveCount(0);
  });

  test('cancel network error via route interception: rollback to CONFIRMED + error toast', async ({ page }) => {
    const trip = await newTrip(2);
    const u = await newUser();
    const b = await bookApi(u, trip.id, 1);
    try {
      await page.route('**/api/v1/bookings/*', (route) =>
        route.request().method() === 'DELETE'
          ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ degraded: true }) })
          : route.continue(),
      );
    } catch (e) {
      test.skip(true, `route interception unsupported in Zen BiDi: ${e}`);
    }
    await login(page, u.email, '/bookings');
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler la réservation' }).click();
    await expect(toasts(page).getByText('Annulation impossible : Service temporairement indisponible, réessayez dans un instant.')).toBeVisible();
    await expect(page.getByText('Confirmée', { exact: true })).toBeVisible(); // rolled back
    await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toBeVisible();
    expect((await api(u.email, 'GET', `/bookings/${b.id}`)).body.status).toBe('CONFIRMED');
  });
});
