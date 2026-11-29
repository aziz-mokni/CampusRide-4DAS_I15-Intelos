# ---------- Etape 1 : compilation (Maven + JDK 25 dans le conteneur) ----------
FROM maven:3.10.2-eclipse-temurin-25-noble AS build
WORKDIR /build
COPY pom.xml .
# telecharge les dependances dans une couche en cache (rapide aux builds suivants)
RUN mvn -B -q dependency:go-offline || true
COPY src ./src
RUN mvn -B -q -DskipTests package

# ---------- Etape 2 : image d'execution (JRE seulement, legere) ----------
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /build/target/*.jar app.jar
USER app
EXPOSE 8085
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-jar", "/app/app.jar"]
