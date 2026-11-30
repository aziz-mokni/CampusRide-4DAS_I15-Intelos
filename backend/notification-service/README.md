# notification-service

Microservice **Notifications** de CampusRide (port **8085**, base **H2**).
La messagerie (conversations / messages) a ete deplacee dans `meeting-service` (port 8086).

## Lancer (sans Docker)
1. Aucune base a installer : H2 est embarquee (fichier `./data/notification_db`). Console : http://localhost:8085/h2-console (user `sa`, mot de passe vide).
2. (optionnel) RabbitMQ sur `localhost:5672`, Eureka sur `localhost:8761`, Keycloak sur `localhost:8180`.
3. `mvn spring-boot:run` (ou le triangle vert d'IntelliJ).

Variables utiles : `EUREKA_ENABLED=false`, `RABBIT_LISTENER_ENABLED=false`, `USERS_URL=http://localhost:8081`,
`KEYCLOAK_CLIENT_SECRET=...`, `MAIL_ENABLED=true`,
`H2_URL=jdbc:h2:mem:notification_db` (base en memoire), `H2_CONSOLE_ENABLED=false`.

Swagger : http://localhost:8085/swagger-ui.html

## API (prefixe /api/v1, JWT Keycloak obligatoire)
| Methode | Endpoint | Description | Codes |
|---|---|---|---|
| GET | /notifications?status,channel,page,size | Mes notifications | 200, 401 |
| GET | /notifications/{id} | Detail | 200, 401, 403, 404 |
| PATCH | /notifications/{id} | Marquer comme lue | 200, 401, 403, 404 |
| DELETE | /notifications/{id} | Supprimer | 204, 401, 403, 404 |
| POST | /notifications | Creer (ADMIN) | 201, 400, 401, 403 |

## Evenements consommes (exchange `covoiturage.events`, queue `notification.queue`)
user.registered, booking.confirmed, booking.rejected, booking.cancelled, payment.completed,
payment.failed, trip.cancelled, review.published, sanction.applied.
Aucun evenement publie.
