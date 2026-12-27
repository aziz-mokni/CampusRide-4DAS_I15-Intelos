# CampusRide 🚗

[![CI](https://github.com/aziz-mokni/CampusRide-4DAS_I15-Intelos/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/aziz-mokni/CampusRide-4DAS_I15-Intelos/actions/workflows/ci.yml)

**Plateforme de covoiturage universitaire** : conception et développement basés sur une architecture microservices.

> Module AWD · Classe 4DASI15 · Groupe **Les Intelos** · Année universitaire 2026–2027
> Encadrant : Mr. Sallemi Oussema

## Idée du projet

Les étudiants se rendent chaque jour sur le campus depuis des quartiers ou des villes mal desservis, alors que de nombreuses voitures roulent avec des places vides. CampusRide met en relation des **étudiants conducteurs** et des **étudiants passagers**, avec un accès réservé aux universitaires (e-mail vérifié) et un système de confiance (avis, score, signalements, sanctions).

**Fonctionnalités principales :** comptes vérifiés · publication et recherche de trajets · réservation et paiement · réputation · modération · notifications et chat.

## Architecture globale

![Architecture globale de CampusRide](documentation/diagrams/architecture_globale.png)

- **Clients** : application web Angular, mobile et Back Office, tous via l'**API Gateway**.
- **Keycloak** émet et valide les JWT ; **Eureka** permet la découverte des services.
- **Chaque microservice** possède sa propre base de données et communique par REST (OpenFeign) ou par événements (**RabbitMQ**).
- **Chaque composant** s'exécute dans son propre conteneur **Docker**.

## Microservices

| Microservice | Port | Base de données | Responsable |
|---|---|---|---|
| Utilisateurs et Auth (`user-auth-service`) | 8081 | PostgreSQL | NourEl Houda Nasfi |
| Trajets (`trip-service`) | 8082 | PostgreSQL | Sahar Raach |
| Réservations et Paiements (`booking-service`) | 8083 | PostgreSQL | Tasnime Kaabachi |
| Réputation et Modération (`reputation-service`) | 8084 | MongoDB | Aziz Mokni |
| Notifications (`notification-service`) | 8085 | H2 | Imen Hammami |
| Messagerie / Meeting (`meeting-service`) | 8086 | MongoDB | Imen Hammami |

Socle commun (développé par toute l'équipe) : `api-gateway` (8080), `discovery-server` (Eureka, 8761), Keycloak (8180), RabbitMQ.

## Technologies

Spring Boot · Spring Cloud OpenFeign · Resilience4j · OpenAPI / Swagger · PostgreSQL · MongoDB · RabbitMQ · Keycloak (JWT) · Docker / Docker Compose · Angular · Clean Architecture.

## Lancer l'application

```bash
docker compose up -d --build     # toute la plateforme, frontend compris : http://localhost:4200
```

Pour le paiement par carte, créer d'abord `backend/booking-service/.env` (ignoré par git) avec une clé Stripe de test : `STRIPE_SECRET_KEY=sk_test_...`. Les prix sont en dinars, mais Stripe débite des euros (compte sans dinar) au taux `STRIPE_EUR_RATE` (0.30 par défaut).

Attendre environ une minute après le démarrage : Eureka met ce temps à déclarer tous les services disponibles, et la Gateway répond 503 en attendant.

Documentation Swagger de tous les services : http://localhost:8080/swagger-ui.html

### Créer un administrateur

Le realm Keycloak est importé sans utilisateurs. Pour obtenir un compte administrateur :

1. S'inscrire sur http://localhost:4200 et compléter son profil.
2. Dans Keycloak (http://localhost:8180, `admin` / `admin`), choisir le realm `covoiturage`, puis *Users* → le compte → *Role mapping* → *Assign role* → `ADMIN`.
3. Se déconnecter puis se reconnecter dans l'application.

Pour une démonstration, `node scripts/demo-reset.mjs` crée les comptes de l'équipe (utilisateur et administrateur) et des données d'exemple. **Ce script efface d'abord toutes les données locales.**

Pour développer le frontend, libérer d'abord le port 4200 :

```bash
docker compose stop frontend
cd frontend && npm install && npm start
```

## Structure du dépôt

```text
CampusRide-4DAS_I15-Intelos/
├── Backend/            # microservices et socle commun
├── Frontend/           # application Angular
├── documentation/
│   ├── presentation/   # présentation de la séance 4
│   └── diagrams/       # diagrammes (architecture globale, classes, interactions…)
├── docker-compose.yml
└── README.md
```

## Organisation du travail

- `main` : version stable · `develop` : intégration des services.
- Une branche par fonctionnalité (ex. `feature/booking-page`), fusion dans `develop` par pull request relue par un autre membre.
- Suivi des tâches avec **GitHub Projects** (À faire, En cours, En revue, Terminé).

## Intégration continue

GitHub Actions ([ci.yml](.github/workflows/ci.yml)) s'exécute à chaque pull request et à chaque push sur `develop` ou `main` : tests des huit services Spring en parallèle, build du frontend Angular, puis build de toutes les images Docker.

## Équipe

| Membre | Rôle |
|---|---|
| Tasnime Kaabachi | Réservations et Paiements |
| Imen Hammami | Notifications et Messagerie (Meeting) |
| Aziz Mokni | Réputation et Modération |
| NourEl Houda Nasfi | Utilisateurs et Auth |
| Sahar Raach | Trajets |

