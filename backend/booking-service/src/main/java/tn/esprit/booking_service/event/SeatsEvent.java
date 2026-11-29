package tn.esprit.booking_service.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record SeatsEvent(String bookingId, String tripId, Integer seats, String reason) {

    // Constructeur pratique (utilisé par le faux service Trajets) : pas de raison
    public SeatsEvent(String bookingId, String tripId, int seats) {
        this(bookingId, tripId, seats, null);
    }
}