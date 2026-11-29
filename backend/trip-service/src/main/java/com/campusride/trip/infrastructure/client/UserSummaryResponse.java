package com.campusride.trip.infrastructure.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Partie utile de GET /api/v1/users/me : id interne de user-auth-service et keycloakId (sub du JWT). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record UserSummaryResponse(String id, String keycloakId) {
}
