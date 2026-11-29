package tn.esprit.booking_service.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record BookingRequest(
        @NotBlank String tripId,
        @NotBlank String passengerId,
        @Min(1) int seats
) {}