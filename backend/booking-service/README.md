# booking-service

Microservice **Reservations et Paiements** de CampusRide (port **8083**, PostgreSQL).

## Lancer (sans Docker)
1. PostgreSQL local sur `localhost:5432` avec la base `booking_db`.
2. RabbitMQ sur `localhost:5672`.
3. Eureka (discovery-server) sur `localhost:8761`.
4. `.\mvnw.cmd spring-boot:run` (ou le triangle vert d'IntelliJ).

Swagger : http://localhost:8083/swagger-ui.html

## Variables d'environnement
| Variable | Role | Defaut |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | Connexion PostgreSQL | `localhost`, `5432`, `booking_db`, `postgres` |
| `DB_PASSWORD` | Mot de passe PostgreSQL | `postgres` |
| `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD` | Connexion RabbitMQ | `localhost`, `5672`, `guest`, `guest` |
| `EUREKA_URL` | Adresse d'Eureka | `http://localhost:8761/eureka` |
| `FAKE_TRIPS_ENABLED` | `true` : faux service Trajets (voir plus bas). `false` : vrai trip-service | `true` |
| `FAKE_USERS_ENABLED` | `true` : passager fictif. `false` : vrai user-auth-service | `true` |
| `TRIPS_URL`, `USERS_URL` | Adresse directe du trip-service / user-auth-service, sans passer par Eureka | vide (trouves par Eureka) |

Ne jamais commiter de mot de passe : les variables se definissent dans la configuration de lancement de l'IDE.

## Lancer avec le vrai trip-service
1. Demarrer PostgreSQL (bases `booking_db` et `trip_db`), RabbitMQ et Eureka.
2. Demarrer le trip-service (port 8082) avec `SECURITY_ENABLED=false` et `CLIENTS_USERS_MOCK_ENABLED=true` (sans Keycloak ni service Utilisateurs).
3. Demarrer le booking-service avec `FAKE_TRIPS_ENABLED=false`.

Si la queue `fake-trips.booking-created` existe deja dans RabbitMQ, la supprimer a la main : elle n'est plus declaree quand `FAKE_TRIPS_ENABLED=false`.

### Test rapide
1. Swagger du trip-service (8082) : `POST /api/v1/trips/locations` deux fois, puis `POST /api/v1/trips`. Noter l'`id` du trajet.
2. Swagger du booking-service (8083) : `POST /bookings` avec ce `tripId`. Reponse `202`, statut `PENDING`, `totalPrice` = places x prix du trajet.
3. Apres 1 a 2 secondes, `GET /bookings/{id}` donne `CONFIRMED` et les places du trajet diminuent.
4. `DELETE /bookings/{id}` : les places remontent.

Cas d'echec : plus de places que disponibles donne `REJECTED` ; un `tripId` inexistant donne un `404` immediat.

## API (prefixe /api/v1, securite JWT Keycloak a venir)
| Methode | Endpoint | Description | Codes |
|---|---|---|---|
| POST | /bookings | Reserver des places (traitement asynchrone) | 202, 400, 404 |
| GET | /bookings/{id} | Detail d'une reservation | 200, 404 |
| GET | /bookings/me?passengerId= | Mes reservations (provisoire, le passager viendra du JWT) | 200 |
| DELETE | /bookings/{id} | Annuler (remboursement si payee) | 204, 404, 409 |
| POST | /bookings/{id}/payment | Payer une reservation CONFIRMED | 201, 400, 404, 409 |
| GET | /bookings/{id}/payment | Consulter le paiement | 200, 404 |

## Evenements (exchange `covoiturage.events`)
Chaque message est une enveloppe : `eventId`, `type`, `occurredAt`, `payload`.
- Publies : `booking.created`, `booking.confirmed`, `booking.rejected`, `booking.cancelled`, `payment.completed`.
- Consommes (queues `booking.seats-reserved`, `booking.seats-rejected`) : `seats.reserved`, `seats.rejected`.
- A venir : `trip.cancelled`, `user.blocked`.

## Elements temporaires
- `FakeTripClient`, `FakeTripsListener` et la queue `fake-trips.booking-created` simulent le service Trajets. Ils ne sont actifs que si `FAKE_TRIPS_ENABLED=true` (valeur par defaut) ; avec `false`, `RemoteTripClient` interroge le vrai trip-service.
- La queue `debug.all-events` permet de lire tous les evenements dans RabbitMQ.

## Limite connue
`RemoteTripClient` ne transmet pas encore de jeton JWT au trip-service. Quand la securite Keycloak sera activee cote trip-service, il faudra propager le jeton de la requete courante.
