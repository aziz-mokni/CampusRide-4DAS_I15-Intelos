import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { PASSWORD } from './support';

// Who may do what in reputation-service. Read-only: every write here is refused or targets nothing.
const as = async (request: APIRequestContext, username: string) => {
  const r = await request.post('http://localhost:8180/realms/covoiturage/protocol/openid-connect/token', {
    form: { client_id: 'campusride-api', grant_type: 'password', username, password: PASSWORD },
  });
  return { headers: { Authorization: `Bearer ${(await r.json()).access_token}` } };
};

test('sanctions are read by the user concerned and admins only', async ({ request }) => {
  const [self, other, admin] = await Promise.all(
    ['aziz@campusride.test', 'imen@campusride.test', 'aziz.admin@campusride.test'].map((u) => as(request, u)),
  );
  const { id } = await (await request.get('/api/v1/users/me', self)).json();
  const url = `/api/v1/users/${id}/sanctions`;
  expect((await request.get(url, self)).status()).toBe(200);
  expect((await request.get(url, other)).status()).toBe(403);
  expect((await request.get(url, admin)).status()).toBe(200);
});

test('only an admin can write completed trips', async ({ request }) => {
  const user = await as(request, 'aziz@campusride.test');
  const admin = await as(request, 'aziz.admin@campusride.test');
  const url = '/api/v1/completed-trips';

  // An empty body and an unknown trip: nothing is written, whatever the answer.
  expect((await request.post(url, { ...user, data: {} })).status()).toBe(403);
  expect((await request.delete(`${url}/unknown`, user)).status()).toBe(403);
  expect((await request.get(`${url}/unknown`, user)).status()).toBe(404); // reading stays open
  expect((await request.post(url, { ...admin, data: {} })).status()).toBe(400);
  expect((await request.delete(`${url}/unknown`, admin)).status()).toBe(404);
});
