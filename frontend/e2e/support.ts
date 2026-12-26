import { Page, expect } from '@playwright/test';

export const PASSWORD = 'CampusRide!2026';
export const USERS = {
  admin: 'admin1',
  driver: 'driver1@campusride.test',
  passenger1: 'passenger1@campusride.test',
  passenger2: 'passenger2@campusride.test',
  newbie: 'newbie@campusride.test', // Keycloak account without a USERS profile
} as const;

/** Logs in through the real Keycloak form starting from a protected URL; ends back on that URL. */
export async function login(page: Page, username: string, path = '/trips'): Promise<void> {
  await page.goto(path);
  await page.waitForURL(/localhost:8180\/realms\/covoiturage\//);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#kc-login').click();
  await page.waitForURL((u) => u.host === 'localhost:4200');
  await expect(page.locator('app-shell, app-landing, app-unavailable').first()).toBeVisible();
}
