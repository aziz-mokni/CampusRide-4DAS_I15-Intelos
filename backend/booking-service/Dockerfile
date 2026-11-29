# ---- Stage 1 : build (compile + package, sans tests) ----
FROM maven:3.9-eclipse-temurin-17 AS build

WORKDIR /app

# Cache des dependances Maven separe du code source
COPY pom.xml .
RUN mvn dependency:go-offline -q

COPY src ./src
RUN mvn clean package -DskipTests -q

# ---- Stage 2 : run (JRE slim) ----
FROM eclipse-temurin:17-jre-jammy AS run

WORKDIR /app

COPY --from=build /app/target/booking-service-0.0.1-SNAPSHOT.jar app.jar

# ---- PostgreSQL ----
ENV DB_HOST=localhost
ENV DB_PORT=5432
ENV DB_NAME=booking_db
ENV DB_PASSWORD=postgres

# ---- RabbitMQ ----
ENV RABBITMQ_HOST=rabbitmq
ENV RABBITMQ_PORT=5672

EXPOSE 8083

ENTRYPOINT ["java", "-jar", "app.jar"]