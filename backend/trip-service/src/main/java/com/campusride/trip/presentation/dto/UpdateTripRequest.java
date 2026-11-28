package com.campusride.trip.presentation.dto;

import com.campusride.trip.domain.enums.TripStatus;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;

import java.math.BigDecimal;
import java.time.Instant;

public record UpdateTripRequest(
        String departureId,
        String arrivalId,
        Instant date,
        @Min(0) Integer places,
        @DecimalMin("0.0") BigDecimal prix,
        TripStatus status
) {
}
