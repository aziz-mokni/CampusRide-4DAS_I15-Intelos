import { expect, test } from '@playwright/test';
import { login } from './support';

// Accounts of scripts/demo-reset.mjs. API answers are faked where needed: nothing is written.
const USER = 'aziz@campusride.test';

test('a place name is never rendered as HTML on the live map', async ({ page }) => {
  const evil = '<img src=x onerror="window.__xss=1">';
  const spot = { id: 'l', campus: evil, ville: 'Tunis', adresse: 'a', latitude: 36.8, longitude: 10.18 };
  // Same point twice: both markers sit at the centre of the map.
  const trip = { id: 't1', driverId: 'd', status: 'PUBLISHED', places: 2, prix: 4, date: '2030-01-01T10:00:00Z', departure: spot, arrival: spot };
  await page.route('**/api/v1/trips/t1', (r) => r.fulfill({ json: trip }));
  await login(page, USER, '/trips/t1/live');

  const map = page.locator('.leaflet-container');
  await expect(page.getByText(evil).first()).toBeVisible();
  const box = (await map.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await expect(async () => {
    await page.mouse.move(x - 60, y);
    await page.waitForTimeout(100);
    await page.mouse.move(x, y);
    await expect(page.locator('.leaflet-tooltip')).toContainText(evil, { timeout: 500 });
  }).toPass({ timeout: 8_000 });
  await expect(page.locator('.leaflet-tooltip img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});

test('ids from a crafted link never reach another endpoint', async ({ page }) => {
  await login(page, USER);
  const calls: string[] = [];
  await page.route('**/api/**', (r) => {
    if (r.request().method() === 'GET') return r.fallback();
    calls.push(r.request().url());
    return r.fulfill({ status: 418, json: {} });
  });
  await page.goto('/bookings?session_id=s&paid=' + encodeURIComponent('../notifications/x?y='));
  await expect(page.getByRole('heading', { level: 1, name: 'Mes réservations' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(calls).toEqual([]);

  await page.goto('/trips/..%2Fusers%2Fme'); // not a valid id: unknown page, back to the landing page
  await expect(page).toHaveURL('http://localhost:4200/');
});
