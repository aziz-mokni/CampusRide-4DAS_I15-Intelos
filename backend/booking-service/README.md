# booking-service

Microservice **Reservations et Paiements** de CampusRide (port **8083**, PostgreSQL).

## Lancer (sans Docker)
1. PostgreSQL local sur `localhost:5432` avec la base `booking_db`.
2. RabbitMQ sur `localhost:5672`.
3. `.\mvnw.cmd spring-boot:run` (ou le triangle vert d'IntelliJ).

Variables utiles : `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `RABBITMQ_HOST`, `RABBITMQ_PORT`.

Swagger : http://localhost:8083/swagger-ui.html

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

## Elements temporaires (a supprimer a l'integration)
- `FakeTripClient` et `FakeTripsListener` simulent le service Trajets.
- La queue `debug.all-events` permet de lire tous les evenements dans RabbitMQ.