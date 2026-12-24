import { expect, test } from '@playwright/test';
import { login } from './support';

const loc = (ville: string, campus = '') => ({ id: ville, campus, ville, adresse: 'x' });
const trip = (id: string, date: string, status: string) => ({
  id, date, status, driverId: 'd', places: 2, prix: 5, departure: loc('Sousse'), arrival: loc('Tunis', 'INSAT'),
});
const PAST = '2020-01-01T08:00:00Z';
const FUTURE = '2099-01-01T08:00:00Z';
const booking = (id: string, tripId: string, status: string) => ({
  id, tripId, status, passengerId: 'p', seats: 1, totalPrice: 5, createdAt: '2020-01-01T08:00:00',
});

test('profile history: only past or closed trips and bookings', async ({ page }) => {
  const trips = [
    trip('t-future', FUTURE, 'PUBLISHED'), trip('t-cancelled', FUTURE, 'CANCELLED'), trip('t-past', PAST, 'PUBLISHED'),
    ...[1, 2, 3, 4].map((i) => trip(`t-done${i}`, PAST, 'COMPLETED')),
  ];
  await page.route('**/api/v1/trips/mine**', (r) => r.fulfill({ json: trips }));
  await page.route(/\/api\/v1\/trips\/t-/, (r) => r.fulfill({ json: trips.find((t) => r.request().url().endsWith(t.id)) }));
  await page.route('**/api/v1/bookings/me**', (r) =>
    r.fulfill({ json: [booking('b1', 't-future', 'CONFIRMED'), booking('b2', 't-future', 'CANCELLED'), booking('b3', 't-past', 'CONFIRMED')] }));
  await login(page, 'aziz@campusride.test', '/profile');

  const mine = page.getByRole('list', { name: /Trajets proposés/ });
  await expect(page.locator('#history-trips')).toHaveText('Trajets proposés (6)');
  await expect(mine.getByRole('listitem')).toHaveCount(5);
  await expect(mine.getByRole('link').first()).toHaveText('Sousse → INSAT, Tunis');
  await expect(mine).toContainText('Passé');
  await expect(mine).not.toContainText('Publié');
  await page.getByRole('button', { name: /Tout afficher/ }).click();
  await expect(mine.getByRole('listitem')).toHaveCount(6);

  await expect(page.locator('#history-bookings')).toHaveText('Réservations (2)');
  await expect(page.getByRole('list', { name: /Réservations/ }).getByRole('listitem')).toHaveCount(2);
});
