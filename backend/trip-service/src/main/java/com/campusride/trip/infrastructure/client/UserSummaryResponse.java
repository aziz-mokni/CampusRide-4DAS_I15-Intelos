package com.campusride.trip.infrastructure.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * Représentation minimale du profil utilisateur retourné par user-auth-service
 * via GET /api/v1/users/me.
 *
 * @param id         Identifiant interne (UUID en base de user-auth-service)
 * @param keycloakId Identifiant Keycloak (sub du JWT)
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record UserSummaryResponse(String id, String keycloakId) {
}








