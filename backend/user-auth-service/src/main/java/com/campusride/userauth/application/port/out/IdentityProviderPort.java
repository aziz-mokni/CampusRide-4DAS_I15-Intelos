package com.campusride.userauth.application.port.out;

public interface IdentityProviderPort {
    /** Crée le compte (rôle USER) et renvoie son id Keycloak. */
    String createAccount(String email, String password, String firstName, String lastName);
    void deleteAccount(String keycloakId);
    /** Désactive le compte (connexion refusée avec un message dédié) et ferme ses sessions. */
    void disableAccount(String keycloakId);
    /** Vrai si Keycloak accepte ce couple identifiant / mot de passe. */
    boolean checkPassword(String username, String password);
    /** Remplace le mot de passe (définitif, pas temporaire). */
    void setPassword(String keycloakId, String password);
}
