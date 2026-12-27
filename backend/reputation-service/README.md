# reputation-service

Microservice **Réputation et Modération** de CampusRide (port **8084**, MongoDB) : avis, score de confiance, signalements et sanctions.

## Lancer (sans Docker)
1. MongoDB local sur `localhost:27017` (`docker compose -f docker-compose.dev.yml up -d`).
2. (optionnel) RabbitMQ sur `localhost:5672`, Eureka sur `localhost:8761`, Keycloak sur `localhost:8180`.
3. `./mvnw spring-boot:run`

Variables utiles : `SECURITY_ENABLED=false` (sans Keycloak ni Utilisateurs), `EUREKA_ENABLED=false`, `RABBIT_HEALTH_ENABLED=false`,
`USERS_URL=http://localhost:8081` (adresse directe d'Utilisateurs, sinon trouvée par Eureka).

Swagger : http://localhost:8084/swagger-ui.html, avec tous les endpoints et leurs codes de retour. Tests : `./mvnw test`.

## Règles métier
- Un avis porte sur un trajet terminé depuis moins de 7 jours. Le conducteur évalue ses passagers, et chaque passager le conducteur.
- Un seul avis par auteur, cible et trajet (409 sinon).
- Score de confiance = moyenne des notes − 0,5 par signalement accepté (minimum 0).
- Un signalement passe de `PENDING` à `UNDER_REVIEW`, puis à `ACCEPTED` ou `REJECTED`. La décision d'un administrateur est définitive.
- Une sanction (`WARNING`, `SUSPENSION`, `BAN`) n'est possible qu'en acceptant un signalement.

## Communication
- **Synchrone** : `GET /users/me` d'Utilisateurs, par OpenFeign et Eureka, pour identifier l'appelant. Délais de 2 s et 3 s, coupe-circuit Resilience4j, réponse 503 en cas de panne.
- **Événements consommés** (queue `reputation.trip-events`) : `booking.confirmed` et `booking.cancelled` (passagers du trajet), `trip.completed` (ouvre les avis).
- **Événements publiés** : `review.published`, `sanction.applied` (avertissement ou suspension), `block.requested` (bannissement).
