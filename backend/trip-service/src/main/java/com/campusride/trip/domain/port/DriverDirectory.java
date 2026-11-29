package com.campusride.trip.domain.port;

/**
 * Port de vérification du conducteur.
 *
 * resolveVerifiedDriverId(keycloakId) :
 *   - retourne l'id interne (UUID en base de user-auth-service) si le conducteur
 *     est actif et possède au moins un véhicule
 *   - retourne null si le conducteur n'est pas éligible (pas de véhicule, bloqué…)
 *   - lève DriverVerificationException si le service est indisponible
 *
 * resolveUserId(keycloakId) :
 *   - retourne l'id interne (UUID en base de user-auth-service) de l'utilisateur courant,
 *     sans exiger de véhicule (utile pour vérifier la propriété d'un trajet existant)
 *   - en mode mock, retourne le keycloakId tel quel
 *   - lève DriverVerificationException si le service est indisponible
 */
public interface DriverDirectory {
    String resolveVerifiedDriverId(String keycloakId);

    String resolveUserId(String keycloakId);
}
