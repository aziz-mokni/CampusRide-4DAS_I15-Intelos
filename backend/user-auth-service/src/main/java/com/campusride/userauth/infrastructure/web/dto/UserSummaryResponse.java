package com.campusride.userauth.infrastructure.web.dto;

/** Vue publique minimale d'un utilisateur (recherche de conducteurs, titres de conversation). */
public record UserSummaryResponse(String id, String keycloakId, String firstName, String lastName) {}
