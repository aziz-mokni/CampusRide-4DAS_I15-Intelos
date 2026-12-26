import { expect, test } from '@playwright/test';
import { login } from './support';

test('login lands on the requested page when the services are up', async ({ page }) => {
  await login(page, 'aziz@campusride.test', '/bookings');
  await expect(page).toHaveURL(/\/bookings$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mes réservations');
});

test('profile service down after login: retry page, then on to the requested page', async ({ page }) => {
  let down = true;
  await page.route('**/api/v1/users/me', (r) => (down ? r.fulfill({ status: 503, json: {} }) : r.continue()));
  await login(page, 'aziz@campusride.test', '/bookings');
  const retry = page.getByRole('button', { name: 'Réessayer' });
  await retry.click();
  await expect(page).toHaveURL(/\/unavailable\?from=%2Fbookings$/);
  await expect(retry).toBeEnabled();

  down = false;
  await retry.click();
  await expect(page).toHaveURL(/\/bookings$/);
});
