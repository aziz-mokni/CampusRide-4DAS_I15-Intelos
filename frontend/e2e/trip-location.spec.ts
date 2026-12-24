import { expect, test } from '@playwright/test';
import { login } from './support';

test('"Nouveau lieu": a map click fills the fields and keeps typed text', async ({ page }) => {
  let reply: object = { name: 'INSAT', category: 'amenity', address: { road: 'Rue A', suburb: 'El Menzah', city: 'Tunis' } };
  await page.route('https://nominatim.openstreetmap.org/**', (r) =>
    r.fulfill({ json: reply, headers: { 'access-control-allow-origin': '*' } }));
  await login(page, 'aziz@campusride.test', '/trips/new');
  await page.getByRole('button', { name: 'Nouveau lieu' }).first().click();
  const map = page.locator('dialog .leaflet-container');
  await map.click({ position: { x: 150, y: 60 } });
  await expect(page.locator('#loc-campus')).toHaveValue('INSAT');
  await expect(page.locator('#loc-ville')).toHaveValue('Tunis');
  await expect(page.locator('#loc-adresse')).toHaveValue('Rue A, El Menzah');

  await page.locator('#loc-campus').clear();
  await page.locator('#loc-campus').fill('Mon campus');
  // A street has no campus name, and no city here: falls back to the governorate.
  reply = { name: 'Rue B', category: 'highway', address: { road: 'Rue B', state: 'Gouvernorat Ariana' } };
  await map.click({ position: { x: 200, y: 90 } });
  await expect(page.locator('#loc-ville')).toHaveValue('Ariana');
  await expect(page.locator('#loc-adresse')).toHaveValue('Rue B');
  await expect(page.locator('#loc-campus')).toHaveValue('Mon campus');
});

test('"Nouveau lieu": campus is optional', async ({ page }) => {
  let sent = '';
  await page.route('**/api/v1/trips/locations', async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    sent = r.request().postData() ?? '';
    await r.fulfill({ status: 201, json: { id: 'qa-loc', campus: '', ville: 'Sousse', adresse: 'Bou Attouch' } });
  });
  await login(page, 'aziz@campusride.test', '/trips/new');
  await page.getByRole('button', { name: 'Nouveau lieu' }).first().click();
  await page.locator('#loc-ville').fill('Sousse');
  await page.locator('#loc-adresse').fill('Bou Attouch');
  await page.getByRole('button', { name: 'Ajouter le lieu' }).click();
  await expect(page.locator('#departureId option:checked')).toHaveText('Sousse (Bou Attouch)');
  if (sent) expect(sent).not.toContain('campus'); // postData is empty under some BiDi versions
});
