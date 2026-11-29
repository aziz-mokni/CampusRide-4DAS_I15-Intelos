# ─────────────────────────────────────────────────────────────
# Stage 1 – Build : compile + package (sans tests)
# ─────────────────────────────────────────────────────────────
FROM maven:3.9-eclipse-temurin-17 AS build

WORKDIR /app

# Cache des dépendances Maven séparément du code source
COPY pom.xml .
RUN mvn dependency:go-offline -q

COPY src ./src
RUN mvn clean package -DskipTests -q

# ─────────────────────────────────────────────────────────────
# Stage 2 – Run : image JRE légère
# ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:17-jre-jammy AS run

WORKDIR /app

COPY --from=build /app/target/user-auth-service-0.0.1-SNAPSHOT.jar app.jar

# ── PostgreSQL ──
ENV DB_HOST=postgres-users
ENV DB_PORT=5432
ENV DB_NAME=campusride_users
ENV DB_USERNAME=postgres
ENV DB_PASSWORD=postgres

# ── Eureka ──
ENV EUREKA_URL=http://discovery-server:8761/eureka
ENV EUREKA_ENABLED=true

# ── RabbitMQ ──
ENV RABBITMQ_HOST=rabbitmq
ENV RABBITMQ_PORT=5672
ENV RABBITMQ_USERNAME=guest
ENV RABBITMQ_PASSWORD=guest

# ── Keycloak : clés publiques pour valider les JWT ──
ENV KEYCLOAK_JWK_URI=http://keycloak:8080/realms/covoiturage/protocol/openid-connect/certs

EXPOSE 8081

ENTRYPOINT ["java", "-jar", "app.jar"]
