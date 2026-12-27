package com.campusride.userauth.infrastructure.web.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** password présent : un admin crée le compte dans Keycloak. Absent : profil du compte appelant. */
public record CreateUserRequest(
        @NotBlank @Email @Size(max = 255) String email,
        @Size(min = 8, max = 128) String password,
        @NotBlank @Size(max = 255) String firstName,
        @NotBlank @Size(max = 255) String lastName,
        @Pattern(regexp = ValidationRules.PHONE, message = ValidationRules.PHONE_MESSAGE) String phone,
        @Size(max = 255) String university,
        @Size(max = 255) @Pattern(regexp = ValidationRules.URL, message = ValidationRules.URL_MESSAGE) String photoUrl,
        @Size(max = 1000) String bio) {}
