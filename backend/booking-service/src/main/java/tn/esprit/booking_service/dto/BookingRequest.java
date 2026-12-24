package tn.esprit.booking_service.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

/** Le passager est toujours l'utilisateur du JWT : un passengerId envoye par un ancien client est ignore. */
public record BookingRequest(
        @NotBlank String tripId,
        @Min(1) int seats
) {}