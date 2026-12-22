package com.campusride.trip.infrastructure.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Partie utile de GET /api/v1/users/me : id interne de user-auth-service, keycloakId (sub du JWT) et statut du compte. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record UserSummaryResponse(String id, String keycloakId, String status) {

    public boolean isActive() {
        return "ACTIVE".equalsIgnoreCase(status);
    }
}
