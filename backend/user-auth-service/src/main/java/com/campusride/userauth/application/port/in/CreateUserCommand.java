package com.campusride.userauth.application.port.in;

/** password non null : le compte est créé dans Keycloak et keycloakId est ignoré. */
public record CreateUserCommand(String keycloakId, String email, String password, String firstName,
        String lastName, String phone, String university, String photoUrl, String bio) {}
