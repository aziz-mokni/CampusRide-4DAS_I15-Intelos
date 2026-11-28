package com.campusride.trip.presentation.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.Instant;

public record CreateTripRequest(
        @NotBlank String departureId,
        @NotBlank String arrivalId,
        @NotNull @Future Instant date,
        @Min(1) int places,
        @NotNull @DecimalMin("0.0") BigDecimal prix
) {
}
