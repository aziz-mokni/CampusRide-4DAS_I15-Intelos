# meeting-service

Microservice **Messagerie** (chat conducteur-passagers) de CampusRide (port **8086**, MongoDB).
Issu de la separation de l'ancien service "Notifications et Messagerie" : les notifications restent
dans `notification-service` (H2), les conversations et messages sont ici.

## Lancer (sans Docker)
1. MongoDB local sur `localhost:27017` (`docker compose -f docker-compose.dev.yml up -d`).
2. (optionnel) Eureka sur `localhost:8761`, Keycloak sur `localhost:8180`.
3. `mvn spring-boot:run` (ou le triangle vert d'IntelliJ).

Variables utiles : `EUREKA_ENABLED=false`, `MONGODB_URI=mongodb://localhost:27017/meeting_db`.

Swagger : http://localhost:8086/swagger-ui.html

## API (prefixe /api/v1, JWT Keycloak obligatoire)
| Methode | Endpoint | Description | Codes |
|---|---|---|---|
| POST | /conversations | Creer une conversation, ou retrouver celle qui existe | 201, 200, 400, 401 |
| GET | /conversations | Mes conversations | 200, 401 |
| DELETE | /conversations/{id} | Supprimer la conversation pour moi | 204, 401, 403, 404 |
| GET | /conversations/{id}/messages | Historique du chat | 200, 401, 403, 404 |
| POST | /conversations/{id}/messages | Envoyer un message | 201, 400, 401, 403, 404 |
| PUT | /conversations/{id}/messages/{messageId} | Modifier mon message | 200, 400, 401, 403, 404 |
| DELETE | /conversations/{id}/messages/{messageId} | Supprimer mon message | 204, 401, 403, 404 |
| POST | /conversations/{id}/attachments | Envoyer une photo | 201, 400, 401, 403, 404, 413 |
| GET | /conversations/{id}/attachments/{attachmentId} | Telecharger une photo | 200, 401, 403, 404 |

Via la Gateway : `http://localhost:8080/api/v1/conversations/**` (route `lb://MEETING`).

## Evenements
Publies sur l'exchange `covoiturage.events` : `message.received` (nouveau message, consomme par `notification-service`)
et `message.read` (conversation lue, sans consommateur pour l'instant). Aucun evenement consomme.
