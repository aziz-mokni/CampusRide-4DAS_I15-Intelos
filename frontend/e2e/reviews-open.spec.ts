import { expect, test } from '@playwright/test';
import { PASSWORD, login } from './support';

test('reviews open by themselves when trip.completed lands just after the page asks', async ({ page, request }) => {
  const user = 'imen@campusride.test'; // passenger of the finished trip of scripts/demo-reset.mjs
  const token = await request.post('http://localhost:8180/realms/covoiturage/protocol/openid-connect/token', {
    form: { client_id: 'campusride-api', grant_type: 'password', username: user, password: PASSWORD },
  });
  const headers = { Authorization: `Bearer ${(await token.json()).access_token}` };
  const [{ tripId }] = await (await request.get('/api/v1/bookings/me', { headers })).json();

  let asked = 0;
  const json = { id: 'c', tripId, driverId: 'd', passengerIds: [] as string[], completedAt: '2026-01-01T08:00:00Z', reviewDeadline: '2099-01-01T08:00:00Z' };
  json.passengerIds = [(await (await request.get('/api/v1/users/me', { headers })).json()).id];
  await page.route('**/api/v1/completed-trips/*', (r) => (++asked <= 2 ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json })));
  await login(page, user, `/trips/${tripId}`);
  await expect(page.getByRole('heading', { name: 'Avis et signalements' })).toBeVisible();
  expect(asked).toBe(3);
});
