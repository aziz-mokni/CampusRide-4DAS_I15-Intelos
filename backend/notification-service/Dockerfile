# ---- Stage 1 : build (compile + package, sans tests) ----
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
# Cache des dependances Maven separe du code source
COPY pom.xml .
RUN mvn dependency:go-offline -q
COPY src ./src
RUN mvn clean package -DskipTests -q

# ---- Stage 2 : run (JRE seul) ----
FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=build /app/target/notification-service-0.0.1-SNAPSHOT.jar app.jar
# Configuration par variables d'environnement : voir docker-compose.yml a la racine
EXPOSE 8085
ENTRYPOINT ["java", "-jar", "app.jar"]
