import { Page, expect, test } from '@playwright/test';
import { login } from './support';

const sanction = (type: string, endDate: string | null) => ({
  id: 's', reportId: 'r', userId: 'u', type, reason: 'Conduite dangereuse', startDate: '2026-01-01T08:00:00Z', endDate,
});
const mock = (page: Page, list: object[]) => page.route(/\/api\/v1\/users\/[^/]+\/sanctions$/, (r) => r.fulfill({ json: list }));
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('suspension: sent to its page until it ends, bookings stay open', async ({ page }) => {
  await mock(page, [sanction('SUSPENSION', '2099-01-01T08:00:00Z')]);
  await login(page, 'aziz@campusride.test', '/trips');
  await expect(page).toHaveURL(/\/sanction$/);
  await expect(heading(page)).toHaveText('Votre compte est suspendu');
  await expect(page.locator('main')).toContainText('2099');
  await expect(page.locator('main')).toContainText('Conduite dangereuse');
  await page.getByRole('link', { name: 'vos réservations' }).click();
  await expect(heading(page)).toHaveText('Mes réservations');

  await page.goBack();
  await mock(page, [sanction('SUSPENSION', '2020-01-01T08:00:00Z')]);
  await page.getByRole('button', { name: 'Vérifier à nouveau' }).click();
  await expect(page).toHaveURL(/\/trips$/);
});

test('blocked account: page shown, reason taken from the ban', async ({ page }) => {
  await mock(page, [sanction('BAN', null)]);
  await page.route('**/api/v1/users/me', async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...(await res.json()), status: 'BLOCKED' } });
  });
  await login(page, 'aziz@campusride.test', '/profile');
  await expect(heading(page)).toHaveText('Votre compte est bloqué');
  await expect(page.locator('main')).toContainText('Conduite dangereuse');
});

test('warning or past suspension: nothing in the way, and no sanction page', async ({ page }) => {
  await mock(page, [sanction('WARNING', null), sanction('SUSPENSION', '2020-01-01T08:00:00Z')]);
  await login(page, 'aziz@campusride.test', '/sanction');
  await expect(page).toHaveURL(/\/trips$/);
});
