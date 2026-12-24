package tn.esprit.booking_service.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

public interface UserClient {
    /** Utilisateur connecte, lu dans USERS avec le JWT de la requete : seule source fiable de l'identite du passager. */
    CurrentUser currentUser();

    /** id interne USERS et statut (ACTIVE ou BLOCKED). */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record CurrentUser(String id, String status) {}
}
