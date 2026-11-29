package com.campusride.trip.infrastructure.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.List;

/** Client du service Utilisateurs, résolu par Eureka (lb://USERS) sauf si clients.users.url est renseigné. */
@FeignClient(name = "USERS", url = "${clients.users.url:}")
public interface UsersClient {

    /** Profil de l'utilisateur du JWT courant (transmis par FeignConfig). */
    @GetMapping("/api/v1/users/me")
    UserSummaryResponse getCurrentUser();

    @GetMapping("/api/v1/users/{id}/vehicles")
    List<VehicleResponse> getUserVehicles(@PathVariable("id") String id);
}
