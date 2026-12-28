package com.campusride.userauth.application.port.out;

public interface IdentityProviderPort {
    /** Crée le compte (rôle USER) et renvoie son id Keycloak. */
    String createAccount(String email, String password, String firstName, String lastName);
    void deleteAccount(String keycloakId);
    /** Désactive le compte (connexion refusée avec un message dédié) et ferme ses sessions. */
    void disableAccount(String keycloakId);
}
