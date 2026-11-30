package com.campusride.userauth.domain.exception;

public class KeycloakIdAlreadyUsedException extends RuntimeException {
    public KeycloakIdAlreadyUsedException(String keycloakId) { super("Compte Keycloak déjà lié à un utilisateur : " + keycloakId); }
}
