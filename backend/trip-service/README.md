# trip-service

Microservice **Trajets** de CampusRide (port **8082**, PostgreSQL).

## Lancer (sans Docker)
1. PostgreSQL local sur `localhost:5432` avec la base `trip_db`.
2. (optionnel) RabbitMQ sur `localhost:5672`, Eureka sur `localhost:8761`, Keycloak sur `localhost:8180`.
3. `.\mvnw.cmd spring-boot:run` (ou le triangle vert d'IntelliJ).

Variables utiles : `DB_PASSWORD=...`, `EUREKA_ENABLED=false`, `RABBIT_LISTENER_ENABLED=false`, `RABBIT_HEALTH_ENABLED=false`, `USERS_URL=http://localhost:8081`.

Swagger : http://localhost:8082/swagger-ui.html

## API (prefixe /api/v1, JWT Keycloak obligatoire)
| Methode | Endpoint | Description | Codes |
|---|---|---|---|
| POST | /trips/locations | Creer un lieu | 201, 400, 401 |
| GET | /trips/locations | Lister les lieux | 200, 401 |
| POST | /trips | Publier un trajet (conducteur verifie) | 201, 400, 401, 403 |
| GET | /trips?from,to,date,maxPrice,page,size | Rechercher des trajets PUBLISHED | 200, 400 |
| GET | /trips/{id} | Detail d'un trajet | 200, 401, 404 |
| PATCH | /trips/{id} | Modifier, annuler ou terminer | 200, 400, 401, 403, 404, 409 |

## Evenements (exchange `covoiturage.events`)
- Consommes (queue `trip.queue`) : `booking.created`, `booking.cancelled`, `user.blocked`.
- Publies : `seats.reserved`, `seats.rejected`, `trip.cancelled`, `trip.completed`.
