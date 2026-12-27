package com.campusride.userauth.infrastructure.web.dto;

/** Règles de saisie partagées par les DTO ; les mêmes que celles du formulaire Angular. Vide = champ non renseigné. */
final class ValidationRules {
    static final String PHONE = "^$|^\\+?[\\d\\s().-]{8,20}$";
    static final String PHONE_MESSAGE = "Numéro de téléphone invalide (8 à 20 chiffres)";
    static final String URL = "^$|^https?://\\S+$";
    static final String URL_MESSAGE = "Lien invalide : il doit commencer par http:// ou https://";

    private ValidationRules() {}
}
