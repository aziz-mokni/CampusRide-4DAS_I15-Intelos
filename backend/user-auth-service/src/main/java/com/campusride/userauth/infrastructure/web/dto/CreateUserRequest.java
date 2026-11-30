package com.campusride.userauth.infrastructure.web.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** password présent : un admin crée le compte dans Keycloak. Absent : profil du compte appelant. */
public record CreateUserRequest(
        @NotBlank @Email String email,
        @Size(min = 8) String password,
        @NotBlank String firstName,
        @NotBlank String lastName,
        String phone,
        String university,
        String photoUrl,
        String bio) {}
