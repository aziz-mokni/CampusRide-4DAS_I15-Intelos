import { Page, Request, expect, test } from '@playwright/test';
import { PASSWORD, USERS, login } from './support';

// QA "realtime": live notifications (polling + optimistic), messaging, live trip map (Leaflet + road route, H3 only for the geofence).
// State is set up through the gateway; UI behaviour is asserted through the UI.

const KC = 'http://localhost:8180/realms/covoiturage/protocol/openid-connect/token';
const GW = 'http://localhost:8080/api/v1';
const SUB = { passenger1: 'ba2d98ce-2e08-406b-8c92-c9e52b5e5d55', driver: 'd5b63e04-db7d-44cc-93df-d161471557e1' };
const LOC = { ghazela: '0ba62e3b-3a51-4a49-9227-aab529f1bb2b', tunis: 'fa8ee7ff-ce6b-4441-9afe-7cb946964c08' };
const TRIP_LIVE = '095dbac3-5b75-4f57-be24-5cba1bbc1178';
const TUNISIA_BOUNDS = { s: 30.2, w: 7.5, n: 37.6, e: 11.6 };
const RUN = Date.now().toString(36);

const tokens = new Map<string, { t: string; exp: number }>();
async function token(user: string): Promise<string> {
  const c = tokens.get(user);
  if (c && c.exp > Date.now()) return c.t;
  const res = await fetch(KC, {
    method: 'POST',
    body: new URLSearchParams({ client_id: 'campusride-api', grant_type: 'password', username: user, password: PASSWORD }),
  });
  const j = (await res.json()) as { access_token: string; expires_in: number };
  if (!j.access_token) throw new Error(`no token for ${user}: ${JSON.stringify(j)}`);
  tokens.set(user, { t: j.access_token, exp: Date.now() + (j.expires_in - 30) * 1000 });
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function createTrip(minutesAhead: number): Promise<string> {
  const r = await api('driver1@campusride.test', 'POST', '/trips', {
    departureId: LOC.ghazela,
    arrivalId: LOC.tunis,
    date: new Date(Date.now() + minutesAhead * 60_000).toISOString(),
    places: 3,
    prix: 4,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

/** Records mutating /api/ calls the page sends. */
function mutations(page: Page): Request[] {
  const list: Request[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) list.push(r);
  });
  return list;
}

const bell = (page: Page) => page.getByRole('button', { name: /^Notifications, \d+ non lue/ });

// ---------------------------------------------------------------- notifications
test.describe.serial('notifications', () => {
  const email = `rt-${RUN}@campusride.test`;
  let userId = '';
  const msg = (k: string) => `QA-${RUN} ${k}`;
  const notify = async (k: string, type = 'REVIEW_PUBLISHED') => {
    const r = await api(USERS.admin, 'POST', '/notifications', { userId, type, message: msg(k) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  const mine = async () => (await api<any[]>(email, 'GET', '/notifications?channel=IN_APP&size=100')).body;

  test.beforeAll(async () => {
    const r = await api(USERS.admin, 'POST', '/users', { email, password: PASSWORD, firstName: 'Rt', lastName: `Qa${RUN}` });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    userId = r.body.id;
    // USER_REGISTERED arrives through RabbitMQ: wait for it so counts are deterministic.
    await expect.poll(async () => (await mine()).length, { timeout: 30_000 }).toBe(1);
    await notify('n1');
    await notify('n2');
  });

  test('bell shows unread badge and count in its accessible name', async ({ page }) => {
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 3 non lues');
    await expect(bell(page).locator('span').filter({ hasText: /^\s*3\s*$/ })).toBeVisible();
  });

  test('new notification appears live (toast + badge) without reload', async ({ page }) => {
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 3 non lues');
    let reloaded = false;
    page.on('framenavigated', (f) => f === page.mainFrame() && (reloaded = true));
    const t0 = Date.now();
    await notify('live-n3');
    const toast = page.getByRole('region', { name: 'Annonces' }).getByText(msg('live-n3'));
    await expect(toast).toBeVisible({ timeout: 20_000 });
    console.log(`[realtime] live notification shown after ${Date.now() - t0} ms`);
    await expect(bell(page)).toHaveAccessibleName('Notifications, 4 non lues');
    expect(reloaded).toBe(false);
  });

  test('popover opens/closes with Esc; clicking an item marks it read optimistically and persists', async ({ page }) => {
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 4 non lues');
    await bell(page).click();
    const pop = page.getByRole('dialog', { name: 'Notifications' });
    await expect(pop).toBeVisible();
    await expect(pop.getByRole('listitem')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(bell(page)).toBeFocused();

    // Delay the PATCH so we can observe the badge before the server answers.
    let patchDone = false;
    await page.route('**/api/v1/notifications/*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      await sleep(2500);
      await route.continue();
    });
    page.on('requestfinished', (r) => r.method() === 'PATCH' && (patchDone = true));
    await bell(page).click();
    await expect(pop).toBeVisible();
    const target = (await mine()).find((n) => n.message === msg('n1'))!;
    const patchReq = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith(`/notifications/${target.id}`));
    await pop.getByRole('button', { name: new RegExp(msg('n1')) }).click();
    await expect(bell(page)).toHaveAccessibleName('Notifications, 3 non lues', { timeout: 1500 });
    expect(patchDone, 'badge must decrement before the PATCH resolves').toBe(false);
    await patchReq;
    await expect.poll(async () => (await mine()).find((n) => n.id === target.id)?.status, { timeout: 10_000 }).toBe('READ');
  });

  test('"Tout marquer comme lu" clears the badge and persists', async ({ page }) => {
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 3 non lues');
    await bell(page).click();
    const pop = page.getByRole('dialog', { name: 'Notifications' });
    await pop.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect(bell(page)).toHaveAccessibleName('Notifications, 0 non lue');
    await expect(pop.getByRole('button', { name: 'Tout marquer comme lu' })).toBeHidden();
    await expect.poll(async () => (await mine()).filter((n) => n.status === 'SENT').length, { timeout: 10_000 }).toBe(0);
  });

  test('/notifications page: filter, mark read, optimistic delete, empty states', async ({ page }) => {
    const id5 = await notify('n5');
    await notify('n6');
    await login(page, email, '/notifications');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notifications');
    const list = page.getByRole('main').getByRole('listitem');
    await expect(list).toHaveCount(6); // USER_REGISTERED + n1,n2,n3 (read) + n5,n6
    const unreadBtn = page.getByRole('button', { name: /Non lues/ });
    await expect(unreadBtn).toHaveText(/\(2\)/);
    await unreadBtn.click();
    await expect(unreadBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(list).toHaveCount(2);
    await page.getByRole('button', { name: `Marquer comme lue : ${msg('n6')}` }).click();
    await expect(list).toHaveCount(1);
    await expect(bell(page)).toHaveAccessibleName('Notifications, 1 non lue');

    // Optimistic delete: the row disappears before the DELETE resolves.
    let delDone = false;
    await page.route('**/api/v1/notifications/*', async (route) => {
      if (route.request().method() !== 'DELETE') return route.continue();
      await sleep(2500);
      await route.continue();
      delDone = true;
    });
    await page.getByRole('button', { name: `Supprimer : ${msg('n5')}` }).click();
    await expect(page.getByText(msg('n5'))).toBeHidden({ timeout: 1500 });
    expect(delDone).toBe(false);
    await expect(page.getByText('Aucune notification non lue')).toBeVisible();
    await expect.poll(async () => (await api(email, 'GET', `/notifications/${id5}`)).status, { timeout: 10_000 }).toBe(404);

    await page.getByRole('button', { name: 'Toutes' }).click();
    await expect(list).toHaveCount(5);
    const del = page.getByRole('button', { name: /^Supprimer : / });
    while ((await del.count()) > 0) {
      const n = await del.count();
      await del.first().click();
      await expect(del).toHaveCount(n - 1);
    }
    await expect(page.getByText('Aucune notification', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tout marquer comme lu' })).toBeDisabled();
    await expect.poll(async () => (await mine()).length, { timeout: 10_000 }).toBe(0);
  });

  test('real event: booking a trip produces BOOKING_CONFIRMED live', async ({ page }) => {
    test.setTimeout(120_000);
    const trip = await createTrip(60 * 24 * 6);
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 0 non lue');
    const b = await api(email, 'POST', '/bookings', { tripId: trip, passengerId: userId, seats: 1 });
    expect([200, 201, 202], JSON.stringify(b.body)).toContain(b.status);
    await expect(bell(page)).not.toHaveAccessibleName('Notifications, 0 non lue', { timeout: 60_000 });
    await bell(page).click();
    await expect(page.getByRole('dialog', { name: 'Notifications' }).getByText('Réservation confirmée')).toBeVisible();
    // tidy: cancel own trip (our entity)
    await api('driver1@campusride.test', 'PATCH', `/trips/${trip}`, { status: 'CANCELLED' });
  });

  test('polling pauses while the tab is hidden', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      (window as any).__vis = 'visible';
      Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => (window as any).__vis });
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => (window as any).__vis === 'hidden' });
    });
    await login(page, email, '/trips');
    await expect(bell(page)).toBeVisible();
    const gets: number[] = [];
    page.on('request', (r) => r.method() === 'GET' && /\/api\/v1\/notifications\?/.test(r.url()) && gets.push(Date.now()));
    await page.evaluate(() => {
      (window as any).__vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(20_000); // > one 15 s polling period
    expect(gets, 'no polling while hidden').toHaveLength(0);
    await page.evaluate(() => {
      (window as any).__vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => gets.length, { timeout: 3000 }).toBeGreaterThan(0);
  });

  test('degraded mode: 503 shows discreet state, no toast spam, keeps items', async ({ page }) => {
    test.setTimeout(90_000);
    await notify('n7');
    await login(page, email, '/trips');
    await expect(bell(page)).toHaveAccessibleName('Notifications, 1 non lue');
    await page.route(/\/api\/v1\/notifications\?/, (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ degraded: true, message: 'down' }) }),
    );
    await expect(bell(page)).toHaveAccessibleName('Notifications, 1 non lue (momentanément indisponibles)', { timeout: 20_000 });
    await bell(page).click();
    const pop = page.getByRole('dialog', { name: 'Notifications' });
    await expect(pop.getByText('Notifications momentanément indisponibles.')).toBeVisible();
    await expect(pop.getByText(msg('n7'))).toBeVisible(); // stale data kept
    await expect(page.locator('app-toasts .toast')).toHaveCount(0);
    await page.goto('/notifications');
    await expect(page.getByRole('status').filter({ hasText: 'momentanément indisponibles' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('app-toasts .toast')).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- messaging
test.describe.serial('messaging', () => {
  let trip = '';
  let conv = '';
  const driverMsg = `QA-${RUN} bonjour du conducteur`;

  test.beforeAll(async () => {
    trip = await createTrip(60 * 24 * 5);
    const c = await api(USERS.driver, 'POST', '/conversations', { tripId: trip, participantIds: [SUB.passenger1] });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    conv = c.body.id;
    expect((await api(USERS.driver, 'POST', `/conversations/${conv}/messages`, { text: driverMsg })).status).toBe(201);
  });
  test.afterAll(async () => {
    if (trip) await api(USERS.driver, 'PATCH', `/trips/${trip}`, { status: 'CANCELLED' });
  });

  test('/messages lists the conversation with its trip route', async ({ page }) => {
    await login(page, USERS.passenger1, '/messages');
    await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
    const link = page.locator(`a[href="/messages/${conv}"]`);
    await expect(link).toContainText('ESPRIT Ghazela →');
    await expect(link).toContainText('1 message · 2 participants');
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/messages/${conv}$`));
  });

  test('conversation: bubbles, composer validation, Enter/Shift+Enter, optimistic send', async ({ page }) => {
    await login(page, USERS.passenger1, `/messages/${conv}`);
    const log = page.getByRole('log', { name: 'Messages de la conversation' });
    await expect(log.getByText(driverMsg)).toBeVisible();
    // Other participant's bubble is not styled as mine.
    await expect(log.locator('div.rounded-2xl', { hasText: driverMsg })).toHaveClass(/bg-card/);
    await expect(log.locator('div.rounded-2xl', { hasText: driverMsg })).toContainText('Participant :');

    const sent = mutations(page);
    const box = page.getByLabel('Votre message');
    const sendBtn = page.getByRole('button', { name: 'Envoyer' });
    // Empty
    await sendBtn.click();
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#chat-text-err')).not.toBeEmpty();
    // Whitespace + Enter
    await box.fill('   \n  ');
    await box.press('Enter');
    // Over the limit: maxlength stops at 2000 and the counter shows it
    await box.fill('x'.repeat(2100));
    const len = (await box.inputValue()).length;
    await expect(page.locator('#chat-text-hint')).toContainText(`${len}/2000`);
    if (len > 2000) {
      await sendBtn.click();
      await expect(box).toHaveAttribute('aria-invalid', 'true');
    }
    expect(len, 'maxlength should cap input at 2000').toBeLessThanOrEqual(2000);
    // Shift+Enter inserts a newline, sends nothing
    await box.fill('');
    await box.pressSequentially('ligne 1');
    await box.press('Shift+Enter');
    await box.pressSequentially('ligne 2');
    await expect(box).toHaveValue('ligne 1\nligne 2');
    expect(sent, 'invalid/unsent input must not reach the gateway').toHaveLength(0);

    // Enter sends; delay the POST to see the optimistic bubble.
    await page.route(`**/api/v1/conversations/${conv}/messages`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await sleep(2000);
      await route.continue();
    });
    await box.press('Enter');
    const mineBubble = log.locator('div.rounded-2xl', { hasText: 'ligne 1' });
    await expect(mineBubble).toContainText('Envoi…', { timeout: 1000 });
    await expect(mineBubble).toHaveClass(/bg-primary/);
    await expect(box).toHaveValue('');
    await expect(mineBubble.locator('time')).toBeVisible({ timeout: 10_000 });
    await expect(mineBubble).not.toContainText('Envoi…');
    expect(sent).toHaveLength(1);
    expect(sent[0].postDataJSON()).toEqual({ text: 'ligne 1\nligne 2' });
    await expect(mineBubble).toHaveCount(1); // no duplicate after the poll
  });

  test('message from the other participant appears without reload (poll)', async ({ page }) => {
    await login(page, USERS.passenger1, `/messages/${conv}`);
    const log = page.getByRole('log', { name: 'Messages de la conversation' });
    await expect(log.getByText(driverMsg)).toBeVisible();
    const text = `QA-${RUN} live ${Date.now()}`;
    const t0 = Date.now();
    expect((await api(USERS.driver, 'POST', `/conversations/${conv}/messages`, { text })).status).toBe(201);
    await expect(log.getByText(text)).toBeVisible({ timeout: 10_000 });
    console.log(`[realtime] incoming message shown after ${Date.now() - t0} ms`);
  });

  test('non-participant sees the "ne participez pas" state', async ({ page }) => {
    await login(page, USERS.passenger2, `/messages/${conv}`);
    await expect(page.getByRole('alert')).toHaveText('Vous ne participez pas à cette conversation.');
    await expect(page.getByLabel('Votre message')).toHaveCount(0);
  });

  test('ContactButton: open conversation for participant, disabled with hint otherwise', async ({ page }) => {
    await login(page, USERS.passenger1, `/trips/${trip}`);
    const open = page.getByRole('link', { name: 'Ouvrir la conversation' });
    await expect(open).toHaveAttribute('href', `/messages/${conv}`);
  });

  test('ContactButton disabled for a passenger with no conversation', async ({ page }) => {
    await login(page, USERS.passenger2, `/trips/${trip}`);
    const sent = mutations(page);
    const btn = page.getByRole('button', { name: 'Contacter le conducteur' });
    await expect(btn).toHaveAttribute('aria-disabled', 'true');
    await expect(btn).toHaveAccessibleDescription(/pas encore disponible/);
    await btn.click();
    await expect(page).toHaveURL(new RegExp(`/trips/${trip}$`));
    expect(sent.filter((r) => r.url().includes('/conversations'))).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- live map
/** Exposes the Leaflet map as window.__map and replaces navigator.geolocation with a controllable stub. */
async function instrument(page: Page, stubGeo = true): Promise<void> {
  await page.addInitScript((stub) => {
    const w = window as any;
    let l: any;
    Object.defineProperty(window, 'L', {
      configurable: true,
      get: () => l,
      set: (v) => {
        l = v;
        v?.Map?.addInitHook?.(function (this: any) {
          w.__map = this;
        });
      },
    });
    w.__geo = { watch: 0, get: 0, clear: [] as number[] };
    if (!stub) {
      const g = navigator.geolocation;
      const ow = g.watchPosition.bind(g);
      g.watchPosition = (...a: any[]) => (w.__geo.watch++, (ow as any)(...a));
      return;
    }
    let cbs: { ok: PositionCallback; err?: PositionErrorCallback } | null = null;
    const mock = {
      watchPosition(ok: PositionCallback, err?: PositionErrorCallback) {
        w.__geo.watch++;
        cbs = { ok, err };
        return 42;
      },
      getCurrentPosition() {
        w.__geo.get++;
      },
      clearWatch(id: number) {
        w.__geo.clear.push(id);
        cbs = null;
      },
    };
    w.__emit = (latitude: number, longitude: number, accuracy = 25) =>
      cbs?.ok({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() } as any);
    w.__deny = () => cbs?.err?.({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' } as any);
    w.__hasWatch = () => !!cbs;
    Object.defineProperty(Navigator.prototype, 'geolocation', { configurable: true, get: () => mock });
  }, stubGeo);
}
const mapInfo = (page: Page) =>
  page.evaluate(() => {
    const m = (window as any).__map;
    const c = m.getCenter();
    let features = 0;
    let highlighted = 0;
    m.eachLayer((l: any) => {
      if (l.feature) features++;
      if (l.options?.color === '#ea580c') highlighted++;
    });
    return { lat: c.lat, lng: c.lng, zoom: m.getZoom(), features, highlighted };
  });
const inBounds = (p: { lat: number; lng: number }) =>
  p.lat >= TUNISIA_BOUNDS.s && p.lat <= TUNISIA_BOUNDS.n && p.lng >= TUNISIA_BOUNDS.w && p.lng <= TUNISIA_BOUNDS.e;

test.describe('live map', () => {
  test('renders Leaflet + OSM tiles, no hexagon layers, no geolocation on load, a11y', async ({ page }) => {
    await instrument(page);
    const tiles: string[] = [];
    page.on('request', (r) => r.url().includes('tile.openstreetmap.org') && tiles.push(r.url()));
    await login(page, USERS.passenger1, '/trips');
    const t0 = Date.now();
    await page.goto(`/trips/${TRIP_LIVE}/live`);
    const region = page.getByRole('region', { name: 'Carte du trajet' });
    await expect(region.locator('.leaflet-container').or(region).first()).toHaveClass(/leaflet-container/);
    await expect.poll(() => page.evaluate(() => !!(window as any).__map)).toBe(true);
    console.log(`[realtime] /live map ready ${Date.now() - t0} ms after goto`);
    const big = await page.evaluate(() =>
      (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter((e) => e.initiatorType === 'script' && e.decodedBodySize > 300_000)
        .map((e) => `${e.name.split('/').pop()} ${(e.decodedBodySize / 1024).toFixed(0)}KiB ${e.duration.toFixed(0)}ms`),
    );
    console.log(`[realtime] large scripts: ${big.join(' | ')}`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(region).toHaveAttribute('aria-describedby', 'live-position');
    await expect(page.locator('#live-position')).toContainText('Itinéraire');
    await expect(page.locator('.leaflet-control-attribution').getByRole('link', { name: 'OpenStreetMap' })).toBeVisible();
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    const info = await mapInfo(page);
    console.log(`[realtime] geojson features=${info.features} zoom=${info.zoom}`);
    expect(info.features).toBe(0); // H3 is computation only: no hexagons drawn
    expect(inBounds(info)).toBe(true);
    // Read-only for a passenger.
    await expect(page.getByRole('button', { name: 'Terminer le trajet' })).toHaveCount(0);
    // No geolocation before the click.
    expect(await page.evaluate(() => (window as any).__geo)).toEqual({ watch: 0, get: 0, clear: [] });
  });

  test('max bounds: cannot zoom out past 6 or pan out of Tunisia', async ({ page }) => {
    await instrument(page);
    await login(page, USERS.passenger1, `/trips/${TRIP_LIVE}/live`);
    await expect.poll(() => page.evaluate(() => !!(window as any).__map)).toBe(true);
    await expect(page.locator('.leaflet-control-zoom-out')).toHaveClass(/leaflet-disabled/);
    const box = (await page.locator('.leaflet-container').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, 2000);
    // Zoom in a bit so panning is possible, then drag hard towards the west/north.
    await page.evaluate(() => (window as any).__map.setZoom(9, { animate: false }));
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(cx - 300, cy - 150);
      await page.mouse.down();
      await page.mouse.move(cx + 300, cy + 150, { steps: 8 });
      await page.mouse.up();
    }
    await expect.poll(async () => inBounds(await mapInfo(page))).toBe(true);
    const b = await page.evaluate(() => (window as any).__map.getBounds().toBBoxString());
    console.log(`[realtime] after pan at z9 bounds=${b}`);
    await page.evaluate(() => (window as any).__map.setView([36.75, 3.06], 9)); // Algiers
    await expect.poll(async () => inBounds(await mapInfo(page))).toBe(true);
    await page.evaluate(() => (window as any).__map.setZoom(3));
    expect((await mapInfo(page)).zoom).toBeGreaterThanOrEqual(6);
  });

  test('geolocation stub: Tunis tracked, Algiers rejected, stop, denied', async ({ page }) => {
    await instrument(page);
    await login(page, USERS.passenger1, `/trips/${TRIP_LIVE}/live`);
    await expect.poll(() => page.evaluate(() => !!(window as any).__map)).toBe(true);
    const status = page.getByRole('status').filter({ hasText: /./ }).last();
    const pos = page.locator('#live-position');

    await page.getByRole('button', { name: 'Partager ma position' }).click();
    await expect(page.getByText('Recherche de votre position…')).toBeVisible();
    await page.evaluate(() => (window as any).__emit(36.8065, 10.1815, 25));
    await expect(page.getByText('Position partagée sur cette carte.')).toBeVisible();
    await expect(pos).toContainText('36.80650, 10.18150 (± 25 m)');
    let info = await mapInfo(page);
    expect(info.highlighted).toBe(1); // accuracy circle (the marker is outlined white)
    expect(info.zoom).toBe(14);
    expect(Math.abs(info.lat - 36.8065)).toBeLessThan(0.01);

    await page.evaluate(() => (window as any).__emit(36.75, 3.06, 25)); // Algiers
    await expect(page.getByText('Votre position est hors de Tunisie : elle est ignorée.')).toBeVisible();
    await expect(pos).toContainText('36.80650, 10.18150'); // last good fix kept
    info = await mapInfo(page);
    expect(inBounds(info)).toBe(true);
    expect(Math.abs(info.lng - 10.1815)).toBeLessThan(0.01);

    await page.getByRole('button', { name: 'Arrêter le partage' }).click();
    expect(await page.evaluate(() => (window as any).__geo.clear)).toEqual([42]);
    expect(await page.evaluate(() => (window as any).__hasWatch())).toBe(false);
    await expect(page.getByRole('button', { name: 'Partager ma position' })).toBeVisible();

    await page.getByRole('button', { name: 'Partager ma position' }).click();
    await page.evaluate(() => (window as any).__deny());
    await expect(page.getByText(/Accès à la position refusé/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Partager ma position' })).toBeVisible();
    void status;
  });

  test('native geolocation via grantPermissions/setGeolocation (BiDi support check)', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 35.8256, longitude: 10.6084, accuracy: 30 }); // Sousse
    await instrument(page, false);
    await login(page, USERS.passenger1, `/trips/${TRIP_LIVE}/live`);
    await page.getByRole('button', { name: 'Partager ma position' }).click();
    await expect(page.locator('#live-position')).toContainText('35.82560, 10.60840', { timeout: 15_000 });
  });

  test('driver "Terminer le trajet" on own trip completes it and opens feedback', async ({ page }) => {
    const trip = await createTrip(20);
    await login(page, USERS.driver, `/trips/${trip}`);
    await page.getByRole('link', { name: 'Démarrer le trajet' }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${trip}/live$`));
    const sent = mutations(page);
    await page.getByRole('button', { name: 'Terminer le trajet' }).click();
    const dlg = page.getByRole('dialog').filter({ hasText: 'Terminer le trajet ?' });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Terminer', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${trip}$`));
    expect(sent.map((r) => [r.method(), r.postDataJSON()])).toEqual([['PATCH', { status: 'COMPLETED' }]]);
    expect((await api(USERS.driver, 'GET', `/trips/${trip}`)).body.status).toBe('COMPLETED');
    await expect(page.getByText('Trajet terminé.')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Avis et signalements' }).or(page.getByText("Les avis s'ouvriront dès que ce trajet sera enregistré comme terminé.")),
    ).toBeVisible({ timeout: 20_000 });
    const opened = await page.getByRole('heading', { name: 'Avis et signalements' }).isVisible();
    console.log(`[realtime] feedback section after completion: ${opened ? 'open' : 'NOT recorded yet'}`);
    expect(opened, 'feedback section should open after completing the trip').toBe(true);
  });
});
