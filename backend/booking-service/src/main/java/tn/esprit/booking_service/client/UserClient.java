package tn.esprit.booking_service.client;

public interface UserClient {
    /** Statut du passager connecte (ACTIVE ou BLOCKED), lu dans USERS avec le JWT de la requete. */
    String currentUserStatus();
}