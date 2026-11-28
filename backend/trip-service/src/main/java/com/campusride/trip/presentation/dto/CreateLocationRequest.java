package com.campusride.trip.presentation.dto;

import jakarta.validation.constraints.NotBlank;

public record CreateLocationRequest(
        @NotBlank String campus,
        @NotBlank String ville,
        @NotBlank String adresse
) {
}
