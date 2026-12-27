package com.campusride.userauth.infrastructure.config;

import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.converter.ResolvedSchema;
import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.annotations.servers.Server;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;

@Configuration
@OpenAPIDefinition(
        info = @Info(
                title = "CampusRide - Utilisateurs et Auth",
                version = "v1",
                description = "Profils, véhicules et statut des comptes. "
                        + "L'authentification est déléguée à Keycloak (JWT Bearer)."),
        servers = @Server(url = "/"),
        security = @SecurityRequirement(name = "bearerAuth"))
@SecurityScheme(
        name = "bearerAuth",
        type = SecuritySchemeType.HTTP,
        scheme = "bearer",
        bearerFormat = "JWT")
public class OpenApiConfig {

    /** Les erreurs sont des Problem Details, pas le type de retour suppose par springdoc ; tout endpoint peut repondre 401. */
    @Bean
    OpenApiCustomizer errorResponses() {
        return api -> {
            ResolvedSchema problem = ModelConverters.getInstance(true)
                    .resolveAsResolvedSchema(new AnnotatedType(ProblemDetail.class));
            api.getComponents().addSchemas("ProblemDetail", problem.schema);
            Content body = new Content().addMediaType(MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    new io.swagger.v3.oas.models.media.MediaType().schema(new Schema<>().$ref("#/components/schemas/ProblemDetail")));
            api.getPaths().values().stream().flatMap(path -> path.readOperations().stream()).forEach(operation -> {
                operation.getResponses().forEach((code, response) -> {
                    if (code.startsWith("4") || code.startsWith("5")) response.setContent(body);
                });
                operation.getResponses().addApiResponse("401", new ApiResponse().description("Jeton absent, invalide ou expiré"));
            });
        };
    }
}
