# CampusRide 🚗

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

## Démo publique gratuite avec GitHub Codespaces

Pour une démonstration temporaire sans carte bancaire ni domaine, le dépôt inclut une configuration Codespaces. Le quota d'un compte GitHub personnel gratuit comprend jusqu'à 120 heures de calcul et 15 Go de stockage par mois; le Codespace s'arrête après inactivité et le lien public n'est disponible que lorsqu'il tourne. Une machine 4 cœurs utilise le quota plus vite, mais est préférable pour lancer tous les microservices.

1. Sur GitHub, ouvrir le dépôt, choisir **Code → Codespaces → Create codespace** et sélectionner une machine 4 cœurs si elle est proposée.
2. Dans le terminal du Codespace, lancer `bash scripts/start-codespaces.sh`. Le script compile le frontend, construit les services Docker séquentiellement et demande un mot de passe admin Keycloak unique; le secret reste dans `.env.codespaces`, ignoré par Git.
3. Dans l'onglet **Ports**, rendre **4200 Public** pour le jury et laisser **8180 Private**. Ne rendez aucun autre port public.
4. Ouvrir le lien du port 8180 (connexion GitHub requise) puis ` /auth/admin/`. Dans le realm `covoiturage`, client `campusride-api`, remplacer les URL de redirection et l'origine Web par les valeurs imprimées par le script.
5. Partager le lien du port 4200. Arrêter le Codespace après la présentation pour préserver le quota.

Le proxy public bloque `/auth/admin`; le port Keycloak direct reste privé dans Codespaces. La base, RabbitMQ et les microservices ne sont pas publiés. Le volume Keycloak persiste dans ce Codespace, mais ce n'est pas un hébergement permanent ni une sauvegarde.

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

## Équipe

| Membre | Rôle |
|---|---|
| Tasnime Kaabachi | Réservations et Paiements |
| Imen Hammami | Notifications et Messagerie (Meeting) |
| Aziz Mokni | Réputation et Modération |
| NourEl Houda Nasfi | Utilisateurs et Auth |
| Sahar Raach | Trajets |

