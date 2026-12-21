import { expect, test } from '@playwright/test';
import { USERS, login } from './support';

test('landing is public', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /se connecter/i }).or(page.getByRole('link', { name: /se connecter/i }))).toBeVisible();
});

test('protected route redirects to Keycloak, then lands on /trips', async ({ page }) => {
  await login(page, USERS.passenger1, '/trips');
  await expect(page).toHaveURL(/\/trips/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
