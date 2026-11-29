package com.campusride.trip.presentation.dto;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Trip;

import java.math.BigDecimal;
import java.time.Instant;

public record TripResponse(
        String id,
        String driverId,
        Instant date,
        int places,
        BigDecimal prix,
        TripStatus status,
        LocationResponse departure,
        LocationResponse arrival
) {
    public static TripResponse from(Trip trip) {
        return new TripResponse(
                trip.getId(),
                trip.getDriverId(),
                trip.getDate(),
                trip.getPlaces(),
                trip.getPrix(),
                trip.getStatus(),
                trip.getDeparture() != null ? LocationResponse.from(trip.getDeparture()) : null,
                trip.getArrival() != null ? LocationResponse.from(trip.getArrival()) : null
        );
    }
}
