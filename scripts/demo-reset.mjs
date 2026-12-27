#!/usr/bin/env node
// Resets the local stack to the presentation scenario:
//   1. wipes every service's data (Keycloak users, Postgres, Mongo, notifications H2),
//   2. creates the team accounts (one regular + one admin each),
//   3. seeds the demo scenario through the real APIs, so every service receives its events.
// Run it again before the presentation: upcoming trips are dated relative to "now".
//
// Usage: node scripts/demo-reset.mjs        (stack running: docker compose start; Node 22+)
import { execFileSync } from 'node:child_process';

const KC = 'http://localhost:8180';
const REALM = 'covoiturage';
const API = 'http://localhost:8080/api/v1';
const PASSWORD = 'CampusRide!2026';
const TEAM = ['Sahar', 'Imen', 'Nour', 'Tasnime', 'Aziz'];
const UNIVERSITY = 'ESPRIT';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('·', ...a);

async function http(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers,
    body: form ? new URLSearchParams(form) : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, location: res.headers.get('location'), body: text ? JSON.parse(text) : null };
}

/** Gateway call; retries while the gateway still answers 503 (service just (re)started). */
async function api(user, method, path, body) {
  for (let i = 0; ; i++) {
    const r = await http(method, API + path, { token: user.token, body });
    if (r.status === 503 && i < 60) {
      await sleep(2000);
      continue;
    }
    if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}

// ---------------------------------------------------------------- wipe
async function kcAdminToken() {
  const r = await http('POST', `${KC}/realms/master/protocol/openid-connect/token`, {
    form: { client_id: 'admin-cli', grant_type: 'password', username: 'admin', password: 'admin' },
  });
  return r.body.access_token;
}

async function wipe() {
  const t = await kcAdminToken();
  const users = (await http('GET', `${KC}/admin/realms/${REALM}/users?max=10000`, { token: t })).body;
  for (const u of users) await http('DELETE', `${KC}/admin/realms/${REALM}/users/${u.id}`, { token: t });
  log(`Keycloak: ${users.length} users deleted`);

  const truncateAll = `DO $$ BEGIN EXECUTE (SELECT 'TRUNCATE ' || string_agg(format('%I', tablename), ', ') || ' CASCADE'
    FROM pg_tables WHERE schemaname = 'public'); END $$;`;
  for (const db of ['campusride_users', 'trip_db', 'booking_db']) {
    docker('exec', 'campusride-postgres', 'psql', '-U', 'postgres', '-d', db, '-qc', truncateAll);
  }
  log('Postgres: users, trips, bookings emptied');

  docker('exec', 'campusride-mongo', 'mongosh', '-u', 'root', '-p', 'root', '--quiet', '--eval',
    `for (const name of ['reputation', 'meeting_db']) { const d = db.getSiblingDB(name);
       d.getCollectionNames().forEach((c) => d[c].deleteMany({})); }`);
  log('Mongo: reputation, messaging emptied');

  // Notifications live in an H2 file on a volume: stop the service, delete the file, start it (schema is recreated).
  const image = docker('inspect', 'campusride-notification', '--format', '{{.Config.Image}}').trim();
  const volume = docker('inspect', 'campusride-notification', '--format',
    '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Name}}{{end}}{{end}}').trim();
  docker('stop', 'campusride-notification');
  docker('run', '--rm', '-v', `${volume}:/app/data`, '--entrypoint', 'sh', image, '-c', 'rm -f /app/data/notification_db.*');
  docker('start', 'campusride-notification');
  log('Notifications: H2 file deleted, service restarted');
}

// ---------------------------------------------------------------- accounts
async function createAccounts() {
  const t = await kcAdminToken();
  const role = async (name) => (await http('GET', `${KC}/admin/realms/${REALM}/roles/${name}`, { token: t })).body;
  const [USER, ADMIN] = [await role('USER'), await role('ADMIN')];
  const accounts = {};
  for (const first of TEAM) {
    for (const admin of [false, true]) {
      const slug = first.toLowerCase();
      const email = `${slug}${admin ? '.admin' : ''}@campusride.test`;
      const lastName = admin ? 'CampusRideAdmin' : 'CampusRideUser';
      // Same shape as user-auth's KeycloakAdminClient: username = email, USER role (+ ADMIN).
      const r = await http('POST', `${KC}/admin/realms/${REALM}/users`, {
        token: t,
        body: {
          username: email, email, firstName: first, lastName, enabled: true, emailVerified: true,
          credentials: [{ type: 'password', value: PASSWORD, temporary: false }],
        },
      });
      if (r.status !== 201) throw new Error(`Keycloak ${email} -> ${r.status} ${JSON.stringify(r.body)}`);
      const sub = r.location.split('/').pop();
      await http('POST', `${KC}/admin/realms/${REALM}/users/${sub}/role-mappings/realm`, {
        token: t, body: admin ? [USER, ADMIN] : [USER],
      });
      const tok = await http('POST', `${KC}/realms/${REALM}/protocol/openid-connect/token`, {
        form: { client_id: 'campusride-api', grant_type: 'password', username: email, password: PASSWORD },
      });
      const user = { email, sub, token: tok.body.access_token };
      // Profile through user-auth (publishes UserRegistered, like the onboarding page).
      user.id = (await api(user, 'POST', '/users', { email, firstName: first, lastName, university: UNIVERSITY })).id;
      accounts[admin ? `${slug}Admin` : slug] = user;
    }
  }
  // La base USERS doit afficher le meme role que Keycloak pour les comptes admin.
  docker('exec', 'campusride-postgres', 'psql', '-U', 'postgres', '-d', 'campusride_users', '-v', 'ON_ERROR_STOP=1', '-qc',
    "UPDATE users SET role = 'ADMIN' WHERE email LIKE '%.admin@campusride.test';");

  log(`Accounts: ${Object.keys(accounts).length} created`);
  return accounts;
}

// ---------------------------------------------------------------- scenario
/** Africa/Tunis is UTC+1 all year. `days` from today at hh:mm Tunis time, as an ISO instant. */
const tunis = (days, hh, mm = 0) => {
  const d = new Date(Date.now() + 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, hh - 1, mm)).toISOString();
};

async function book(passenger, trip, method) {
  const b = await api(passenger, 'POST', '/bookings', { tripId: trip.id, passengerId: passenger.id, seats: 1 });
  for (let i = 0; i < 30; i++) {
    const cur = await api(passenger, 'GET', `/bookings/${b.id}`);
    if (cur.status !== 'PENDING') {
      if (cur.status !== 'CONFIRMED') throw new Error(`booking ${b.id} ended ${cur.status}`);
      if (method) await api(passenger, 'POST', `/bookings/${b.id}/payment`, { method });
      return cur;
    }
    await sleep(1000); // booking saga
  }
  throw new Error(`booking ${b.id} still PENDING`);
}

/** Reputation opens the reviews by itself, from the booking.confirmed and trip.completed events. */
async function complete(driver, trip, passengers) {
  await api(driver, 'PATCH', `/trips/${trip.id}`, { status: 'COMPLETED' });
  for (let i = 0; i < 30; i++) {
    const r = await http('GET', `${API}/completed-trips/${trip.id}`, { token: driver.token });
    if (r.status === 200 && passengers.every((p) => r.body.passengerIds.includes(p.id))) return;
    await sleep(1000);
  }
  throw new Error(`trip ${trip.id}: reviews not opened (is reputation-service up to date?)`);
}

const review = (author, target, trip, rating, comment) =>
  api(author, 'POST', '/reviews', { tripId: trip.id, authorId: author.id, targetId: target.id, rating, comment });

async function seed(a) {
  const { aziz, sahar, imen, nour, tasnime } = a;
  await api(aziz, 'POST', `/users/${aziz.id}/vehicles`, { brand: 'Peugeot', model: '208', color: 'Blanche', plateNumber: '214 TU 5873', seats: 4 });
  await api(sahar, 'POST', `/users/${sahar.id}/vehicles`, { brand: 'Kia', model: 'Picanto', color: 'Rouge', plateNumber: '198 TU 3321', seats: 4 });

  // Coordinates from OpenStreetMap (Nominatim).
  const place = (campus, ville, adresse, latitude, longitude) =>
    api(aziz, 'POST', '/trips/locations', { campus, ville, adresse, latitude, longitude });
  const esprit = await place('ESPRIT', 'Ariana', 'Pôle technologique El Ghazela', 36.8997771, 10.1899728);
  const barcelone = await place('Place de Barcelone', 'Tunis', 'Place de Barcelone', 36.7965933, 10.1804246);
  const marsa = await place('La Marsa Plage', 'La Marsa', 'Corniche de La Marsa', 36.8938867, 10.3216922);
  const sousse = await place('Gare routière de Sousse', 'Sousse', 'Avenue du 15 Octobre 1963', 35.8144521, 10.6308336);

  const trip = (driver, from, to, date, places, prix) =>
    api(driver, 'POST', '/trips', { departureId: from.id, arrivalId: to.id, date, places, prix });
  const soon = new Date(Date.now() + 2 * 3600_000).toISOString(); // "past" trips: created ahead, then completed

  // 1. Finished: Aziz drove Imen and Nour to Tunis. Imen and Aziz reviewed each other; Nour has not yet (live demo).
  const t1 = await trip(aziz, esprit, barcelone, soon, 3, 4);
  await book(imen, t1, 'CASH'); // CARD needs a person on Stripe's page
  await book(nour, t1, 'CASH');
  await complete(aziz, t1, [imen, nour]);
  await review(imen, aziz, t1, 5, 'Ponctuel et conduite prudente. Je recommande !');
  await review(aziz, imen, t1, 5, "Passagère à l'heure, merci !");

  // 2. Finished: Sahar drove Tasnime from La Marsa; Tasnime reviewed her and reported the delay (pending moderation).
  const t2 = await trip(sahar, marsa, esprit, soon, 3, 4);
  await book(tasnime, t2, 'CASH');
  await complete(sahar, t2, [tasnime]);
  await review(tasnime, sahar, t2, 3, 'Trajet agréable, mais 30 minutes de retard.');
  await api(tasnime, 'POST', '/reports', {
    reporterId: tasnime.id, reportedUserId: sahar.id, tripId: t2.id, reason: 'OTHER',
    description: 'Départ avec 30 minutes de retard, sans prévenir les passagers.',
  });

  // 3. Upcoming: Aziz, Tunis -> ESPRIT. Tasnime booked (not paid yet) and wrote to Aziz.
  const t3 = await trip(aziz, barcelone, esprit, tunis(7, 7, 30), 3, 3.5);
  await book(tasnime, t3);
  const conv = await api(tasnime, 'POST', '/conversations', { tripId: t3.id, participantIds: [aziz.sub] });
  await api(tasnime, 'POST', `/conversations/${conv.id}/messages`, { text: 'Bonjour Aziz, je serai devant la place de Barcelone à 7 h 25.' });
  await api(aziz, 'POST', `/conversations/${conv.id}/messages`, { text: 'Parfait ! Peugeot 208 blanche, je te fais signe en arrivant.' });

  // 4. Upcoming, no booking yet: for booking live (e.g. as Nour).
  await trip(sahar, esprit, marsa, tunis(7, 17, 30), 3, 4);

  // 5. Upcoming long trip: shows the road route on the live map.
  await trip(aziz, sousse, esprit, tunis(9, 7), 3, 15);
  log('Scenario: 2 vehicles, 4 places, 5 trips, 4 bookings, 3 reviews, 1 report, 1 conversation');
}

await wipe();
const accounts = await createAccounts();
await seed(accounts);
console.log(`\nDone. Password for every account: ${PASSWORD}`);
for (const [k, u] of Object.entries(accounts)) console.log(`  ${k.padEnd(12)} ${u.email}`);
