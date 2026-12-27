# Appels synchrones et asynchrones

- **Synchrone** : l'appelant attend la réponse (HTTP, SMTP). Log `[SYNC]`.
- **Asynchrone** : l'événement part dans RabbitMQ et l'appelant continue sans attendre (exchange `covoiturage.events`). Log `[ASYNC]`.

## Suivre une action depuis le frontend

1. `npm start` (dans `frontend/`) lance l'application et affiche en direct les logs de tous les services dans le même terminal. Sans le frontend : `node scripts/trace.mjs`.
2. Dans le navigateur (F12, onglet Console), chaque appel affiche son identifiant : `[SYNC] [3fa9c1d2] POST /api/v1/bookings -> 202 (45 ms)`.
3. `node scripts/trace.mjs 3fa9c1d2` n'affiche que cette action, y compris ce qu'elle déclenche ensuite dans les autres services.

Le frontend envoie l'identifiant dans l'en-tête `X-Trace-Id`. Chaque service le transmet aux services qu'il appelle et aux événements qu'il publie.
La console du navigateur ne montre que les appels du frontend : la partie asynchrone se passe dans les services, donc dans le terminal.

## Synchrone

### Frontend → API Gateway → service

| Chemin | Service |
|---|---|
| `/users/{id}/reviews`, `/score`, `/sanctions`, `/reviews`, `/reports`, `/completed-trips`, `/sanctions` | Réputation |
| `/users/**` (sauf ci-dessus) | Utilisateurs |
| `/trips/**` | Trajets |
| `/bookings/**` (paiement compris) | Réservations |
| `/notifications/**` | Notifications |
| `/conversations/**` | Messagerie |

Le backend n'a pas de push (ni WebSocket ni SSE) : le frontend **interroge régulièrement**, avec des appels synchrones.

| Quoi | Intervalle |
|---|---|
| Statut d'une réservation `PENDING` | 2 s |
| Messages de la conversation ouverte | 4 s |
| Notifications | 15 s |

### Service → service

Tous ces appels passent par **OpenFeign**, qui trouve le service par son nom dans Eureka (`lb://USERS`, `lb://TRIPS`) et transmet le JWT de l'appelant. Délais : 2 s pour la connexion, 3 s pour la réponse. Trajets, Réservations et Réputation répondent 503 si le service appelé est en panne ; un coupe-circuit Resilience4j cesse alors de l'appeler pendant 15 s.

| Appelant | Appelé | Quand |
|---|---|---|
| Trajets | Utilisateurs `GET /users/me`, `GET /users/{id}/vehicles` | publier un trajet (conducteur actif avec véhicule) |
| Trajets | Utilisateurs `GET /users/me` | « Mes trajets », modification d'un trajet |
| Réservations | Utilisateurs `GET /users/me` | chaque appel `/bookings` (identité du passager) |
| Réservations | Trajets `GET /trips/{id}` | créer une réservation (prix) |
| Réputation | Utilisateurs `GET /users/me` | publier, modifier ou supprimer un avis ; signaler ; décider d'un signalement ; lire des sanctions (identité de l'appelant) |
| Notifications | Utilisateurs `GET /users/me` | chaque appel `/notifications` |
| Notifications | Utilisateurs `GET /users/{id}` | envoi d'un e-mail, en traitant un événement |

### Vers l'extérieur

| Appelant | Appelé | Quand | Log |
|---|---|---|---|
| Frontend | Keycloak | connexion, inscription, renouvellement du jeton | non |
| Frontend | OpenStreetMap, Nominatim, OSRM | carte, adresse, itinéraire | non |
| Réservations | Stripe | payer par carte, confirmer le paiement, rembourser une annulation | non |
| Utilisateurs | Keycloak (admin) | un admin crée un compte ; suppression d'un compte | oui |
| Notifications | Keycloak (jeton de service) | avant `GET /users/{id}` | oui |
| Notifications | SMTP (Mailpit) | e-mail | oui |
| Gateway et tous les services sauf Réservations | Keycloak (clés publiques) | vérification des JWT | non |
| Tous | Eureka | enregistrement et découverte | non |

## Asynchrone

| Événement | Publié par | Déclenché par | Consommé par | Effet |
|---|---|---|---|---|
| `user.registered` | Utilisateurs | création du profil | Notifications | bienvenue + e-mail |
| `user.blocked` | Utilisateurs | un admin bloque un compte | Trajets | annule ses trajets actifs |
| `booking.created` | Réservations | réserver | Trajets | tente de retirer les places |
| `seats.reserved` | Trajets | places retirées | Réservations | réservation `CONFIRMED` |
| `seats.rejected` | Trajets | plus assez de places | Réservations | réservation `REJECTED` |
| `booking.confirmed` | Réservations | `seats.reserved` | Notifications, Réputation | notification + e-mail ; retient le passager du trajet |
| `booking.rejected` | Réservations | `seats.rejected` | Notifications | notification + e-mail |
| `booking.cancelled` | Réservations | annuler une réservation | Trajets, Notifications, Réputation | rend les places ; notification + e-mail ; oublie le passager |
| `message.received` | Messagerie | envoyer un message | Notifications | notification (sans e-mail) |
| `sanction.applied` | Réputation | avertissement ou suspension décidés par un admin | Notifications | notification + e-mail |
| `block.requested` | Réputation | bannissement décidé par un admin | Utilisateurs | bloque le compte, puis `user.blocked` |
| `payment.completed` | Réservations | payer | Notifications | notification + e-mail au passager |
| `trip.cancelled` | Trajets | annuler un trajet, `user.blocked` | Notifications | notifie le conducteur seulement (voir ci-dessous) |
| `trip.completed` | Trajets | terminer un trajet | Notifications, Réputation | notifie le conducteur ; ouvre les avis entre conducteur et passagers |
| `review.published` | Réputation | publier un avis | Notifications | notification + e-mail à la personne évaluée |
| `message.read` | Messagerie | lire une conversation | personne | **aucun** |

### Exemple : réserver une place

```
[SYNC]  Frontend → Réservations      POST /bookings            → 202 PENDING
[SYNC]  Réservations → Utilisateurs  GET /users/me
[SYNC]  Réservations → Trajets       GET /trips/{id}
[ASYNC] Réservations publie          booking.created
[ASYNC] Trajets traite, publie       seats.reserved
[ASYNC] Réservations traite, publie  booking.confirmed
[ASYNC] Notifications traite         notification + e-mail
[SYNC]  Frontend → Réservations      GET /bookings/{id} toutes les 2 s, jusqu'à CONFIRMED
```

## Liens manquants (constatés dans le code)

- **Une suspension n'est appliquée que par le frontend** : la personne est notifiée (`sanction.applied`), puis le frontend lit `GET /users/{id}/sanctions` et affiche la page « Compte suspendu » jusqu'à la date de fin. Les autres services ne la vérifient pas.
- **Réputation ne connaît que les réservations confirmées depuis qu'elle écoute `booking.confirmed`** : pour un trajet réservé avant, un admin doit encore appeler `POST /completed-trips` à la main.
- **Les passagers ne sont pas prévenus d'un trajet annulé ou terminé** : `trip.cancelled` et `trip.completed` ne contiennent que le conducteur.
- `payment.failed` est écouté mais jamais publié.
- La file `debug.all-events` reçoit une copie de tout et n'a aucun consommateur : elle grossit sans fin.
