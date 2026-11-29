package com.campusride.trip.infrastructure.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.List;

/**
 * Client du service Utilisateurs. Sans URL, le nom USERS est resolu par Eureka
 * (lb://USERS).
 * Pour pointer directement un service local :
 * clients.users.url=http://localhost:8081
 */
@FeignClient(name = "USERS", url = "${clients.users.url:}")
public interface UsersClient {

    /**
     * Récupère le profil de l'utilisateur courant (token JWT transmis par FeignJwtInterceptor).
     * Retourne l'id interne (UUID en base) distinct du keycloakId.
     */
    @GetMapping("/api/v1/users/me")
    UserSummaryResponse getCurrentUser();

    @GetMapping("/api/v1/users/{id}/vehicles")
    List<VehicleResponse> getUserVehicles(@PathVariable("id") String id);
}
