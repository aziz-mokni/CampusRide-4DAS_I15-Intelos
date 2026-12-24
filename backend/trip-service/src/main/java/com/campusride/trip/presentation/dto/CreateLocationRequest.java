package com.campusride.trip.presentation.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;

/** Campus is optional (stored as "" when absent). Coordinates are optional (WGS84), but must come as a pair. */
public record CreateLocationRequest(
        String campus,
        @NotBlank String ville,
        @NotBlank String adresse,
        @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @DecimalMin("-180") @DecimalMax("180") Double longitude
) {
}
