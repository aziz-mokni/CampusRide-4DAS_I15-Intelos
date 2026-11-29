package com.campusride.trip.domain.port;

/**
 * Traduit le keycloakId en id interne de user-auth-service (le keycloakId tel quel en mode mock).
 * Lève DriverVerificationException si le service Utilisateurs est indisponible.
 */
public interface DriverDirectory {
    /** null si le conducteur n'est pas éligible (pas de véhicule, bloqué...). */
    String resolveVerifiedDriverId(String keycloakId);

    /** Sans exiger de véhicule : sert à vérifier la propriété d'un trajet. */
    String resolveUserId(String keycloakId);
}
