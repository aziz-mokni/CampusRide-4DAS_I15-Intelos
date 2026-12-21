// Exécuté une seule fois, au premier démarrage (volume mongo_data vide).
// Un utilisateur par microservice, limité à sa propre base.
[
  ['reputation', 'reputation_svc'],
  ['meeting_db', 'meeting_svc'],
].forEach(([dbName, user]) =>
  db.getSiblingDB(dbName).createUser({ user, pwd: user, roles: [{ role: 'readWrite', db: dbName }] })
);
