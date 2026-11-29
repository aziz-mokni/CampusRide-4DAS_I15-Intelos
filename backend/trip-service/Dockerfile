# ─────────────────────────────────────────────────────────────
# Stage 1 – Build : compile + package (sans tests)
# ─────────────────────────────────────────────────────────────
FROM maven:3.9-eclipse-temurin-17 AS build

WORKDIR /app

# Cache des dépendances Maven séparément du code source
COPY pom.xml .
RUN mvn dependency:go-offline -q

# Copie du code source et build
COPY src ./src
RUN mvn clean package -DskipTests -q

# ─────────────────────────────────────────────────────────────
# Stage 2 – Run : image JRE slim (légère, ~200 MB)
# ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:17-jre-jammy AS run

WORKDIR /app

# Copie uniquement le JAR produit par le stage build
COPY --from=build /app/target/trip-service-0.0.1-SNAPSHOT.jar app.jar

# ── Base de données PostgreSQL ──
ENV DB_HOST=localhost
ENV DB_PORT=5432
ENV DB_NAME=trip_db
ENV DB_PASSWORD=postgres

# ── Eureka ──
ENV EUREKA_URL=http://discovery-server:8761/eureka
ENV EUREKA_ENABLED=true

# ── RabbitMQ ──
ENV RABBITMQ_HOST=rabbitmq
ENV RABBITMQ_PORT=5672
ENV RABBIT_LISTENER_ENABLED=true
ENV RABBIT_HEALTH_ENABLED=true

# ── Sécurité Keycloak & Feature flags ──
ENV SECURITY_ENABLED=true
ENV KEYCLOAK_JWK_URI=http://keycloak:8080/realms/covoiturage/protocol/openid-connect/certs
ENV USERS_MOCK_ENABLED=false

EXPOSE 8082

ENTRYPOINT ["java", "-jar", "app.jar"]
