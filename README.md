<div align="center">

# 🚗 CampusRide

**Plateforme de covoiturage universitaire en architecture microservices**

![Spring Boot](https://img.shields.io/badge/Spring_Boot-6DB33F?logo=springboot&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-DD0031?logo=angular&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-FF6600?logo=rabbitmq&logoColor=white)
![Keycloak](https://img.shields.io/badge/Keycloak-4D4D4D?logo=keycloak&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

### [🌐 Accéder à la démo live](https://orange-succotash-jj64vq7w9xvw3qjrr-4200.app.github.dev)

</div>

> **Note :** la démo est hébergée sur GitHub Codespaces. Elle n'est accessible que lorsque le Codespace est démarré.

---

## Sommaire

- [À propos](#à-propos)
- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Technologies](#technologies)
- [Démarrage rapide](#démarrage-rapide)
- [Aperçu](#aperçu)
- [API et événements](#api-et-événements)
- [Supervision](#supervision)
- [État du projet](#état-du-projet)
- [Équipe](#équipe)

## À propos

De nombreux étudiants rejoignent le campus depuis des zones mal desservies, pendant que d'autres font le même trajet avec des places vides. **CampusRide** les met en relation, avec des mécanismes de confiance (avis, score, signalements, sanctions).

## Fonctionnalités

- **Comptes** : inscription et connexion via Keycloak, profil, véhicules, administration.
- **Trajets** : publication, recherche par campus, date et prix, annulation, clôture.
- **Réservations et paiements** : réservation de places, paiement en espèces ou par carte (Stripe, mode test), annulation.
- **Réputation** : notes, avis, score de confiance, signalements et sanctions.
- **Communication** : notifications et chat entre conducteur et passagers (texte, photo, position).

## Architecture

![Architecture globale](documentation/diagrams/architecture_campusride_simple.png)

| Service | Rôle | Port | Base de données |
|---|---|---|---|
| `user-auth-service` | Profils, véhicules, statut des comptes | 8081 | PostgreSQL |
| `trip-service` | Trajets et places | 8082 | PostgreSQL |
| `booking-service` | Réservations et paiements | 8083 | PostgreSQL |
| `reputation-service` | Avis et modération | 8084 | MongoDB |
| `notification-service` | Notifications | 8085 | H2 |
| `meeting-service` | Messagerie | 8086 | MongoDB |
| `api-gateway` | Point d'entrée unique (`/api/v1/**`) | 8080 | |
| `discovery-server` | Registre Eureka | 8761 | |

**Principes de conception**

- Une base de données par service.
- Clean Architecture dans chaque service (Domaine, Application, Infrastructure).
- Communication synchrone en REST et asynchrone via RabbitMQ (exchange `covoiturage.events`).
- Saga chorégraphiée pour la réservation.

```mermaid
sequenceDiagram
    participant B as Réservations
    participant T as Trajets
    participant N as Notifications
    B->>T: booking.created
    T->>B: seats.reserved / seats.rejected
    B->>N: booking.confirmed / booking.rejected
```

### Cas d'utilisation

<p align="center">
  <img src="documentation/diagrams/usecasegenerale.png" alt="Diagramme de cas d'utilisation" width="60%">
</p>

## Technologies

| Domaine | Outils |
|---|---|
| Backend | Spring Boot, OpenFeign, Resilience4j, OpenAPI / Swagger |
| Frontend | Angular |
| Données | PostgreSQL, MongoDB, H2 |
| Messagerie inter-services | RabbitMQ |
| Sécurité | Keycloak, JWT |
| Infrastructure | Docker Compose, Spring Cloud Gateway, Eureka |
| Supervision | Actuator, Prometheus, Grafana |

## Démarrage rapide

### Prérequis

- Git
- Docker et Docker Compose
- Une clé Stripe de test (pour le paiement par carte)

### Installation

```bash
git clone https://github.com/<proprietaire>/campusride-4dasi15-les-intelos.git
cd campusride-4dasi15-les-intelos
export STRIPE_SECRET_KEY=sk_test_xxxxxxxx
docker compose up --build
```

### Accès local

| Interface | Adresse |
|---|---|
| Application | http://localhost:4200 |
| Swagger unifié | http://localhost:8080/swagger-ui.html |
| Keycloak | http://localhost:8180 |
| Eureka | http://localhost:8761 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3000 |

### Structure du dépôt

```text
.
├── backend/            # 6 microservices, API Gateway, Eureka
├── frontend/           # Application Angular
├── documentation/      # Diagrammes et captures
├── docker-compose.yml
└── README.md
```

## Aperçu

### Comptes

| Connexion | Profil et véhicules |
|---|---|
| ![Connexion](documentation/captures/Angular-Users_Login.jpg) | ![Profil](documentation/captures/Angular-Users_Profile.jpg) |
| **Administration des comptes** | **Compte bloqué** |
| ![Liste des comptes](documentation/captures/Angular-Users_List.jpg) | ![Compte bloqué](documentation/captures/Angular-Users_Sanction.jpg) |

### Trajets

| Recherche | Création d'un lieu |
|---|---|
| ![Recherche de trajets](documentation/captures/angular-trips-list.png) | ![Nouveau lieu](documentation/captures/angular-trips-new.png) |

### Réservations et paiements

| Réservations | Stripe Checkout | Paiement confirmé |
|---|---|---|
| ![Réservations](documentation/captures/angular-paiement.png) | ![Stripe](documentation/captures/angular-stripe.png) | ![Succès](documentation/captures/angular-paiement-reussi.png) |

### Messagerie et notifications

| Chat | Notifications |
|---|---|
| ![Messagerie](documentation/captures/angular-messaging.png) | ![Notification](documentation/captures/Angular-Users_Notification.jpg) |

## API et événements

Toutes les routes sont préfixées par `/api/v1` et protégées par un JWT. Les erreurs suivent le format *Problem Details* (RFC 9457).

<details>
<summary><b>Captures Swagger</b></summary>

#### Portail unifié
![Gateway](documentation/captures/swagger-gateway.png)

#### Utilisateurs
![Users](documentation/captures/Swagger-Users.jpg)

#### Trajets
![Trips](documentation/captures/swagger-trips.png)

#### Réservations
![Bookings](documentation/captures/swagger-bookings.jpg)

![Réponse 202](documentation/captures/booking-202.png)

#### Réputation
![Reputation](documentation/captures/swagger-reputation.png)

#### Notifications
![Notifications](documentation/captures/swagger-notifications.jpg)

#### Messagerie
![Meeting](documentation/captures/swagger-meeting.png)

</details>

## Supervision

Prometheus découvre les services dans Eureka et Grafana affiche leur état, le trafic, les erreurs, la mémoire et le CPU.

![Tableau de bord Grafana](documentation/captures/grafana-dashboard.png)

<details>
<summary><b>Cibles Prometheus et test de panne</b></summary>

![Cibles Prometheus](documentation/captures/prometheus-targets.png)

![Panne du service Trajets](documentation/captures/grafana-panne-trips.png)

</details>

## État du projet

Projet académique en cours de développement. Éléments prévus ou limites connues :

- Restriction aux adresses e-mail universitaires et vérification de l'e-mail.
- Annulation automatique des réservations lors de l'annulation d'un trajet.
- Remboursement réel chez Stripe (il est actuellement enregistré en base seulement) et webhooks.
- Conversion de devise : les montants sont facturés tels quels en euros sur Stripe.
- Contrôle du propriétaire sur certaines routes de réservation.

## Équipe

**Les Intelos**, classe 4DASI15, année universitaire 2026–2027

| Membre | Responsabilité |
|---|---|
| Tasnime Kaabachi | Réservations et Paiements |
| Imen Hammami | Messagerie |
| Aziz Mokni | Réputation et Modération |
| NourEl Houda Nasfi | Utilisateurs et Auth |
| Sahar Raach | Trajets |

Le socle commun et le service de notifications sont développés par toute l'équipe.

**Encadrant :** Mr. Sallemi Oussema · **Module :** AWD
