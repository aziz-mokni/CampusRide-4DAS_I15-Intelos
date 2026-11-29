package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.domain.exception.ResourceNotFoundException;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.DriverDirectory;
import com.campusride.trip.domain.port.LocationRepository;
import com.campusride.trip.domain.port.TripRepository;

import java.math.BigDecimal;
import java.time.Instant;

public class PublishTripUseCase {

    private final TripRepository trips;
    private final LocationRepository locations;
    private final DriverDirectory drivers;

    public PublishTripUseCase(TripRepository trips, LocationRepository locations, DriverDirectory drivers) {
        this.trips = trips;
        this.locations = locations;
        this.drivers = drivers;
    }

    public Trip execute(String keycloakId, String departureId, String arrivalId,
                        Instant date, int places, BigDecimal prix) {
        if (keycloakId == null || keycloakId.isBlank()) {
            throw new ForbiddenOperationException("Authenticated driver required");
        }

        // Vérifie que le conducteur a un véhicule ET retourne son id interne (UUID en base).
        // En mode mock, retourne le keycloakId lui-même (pas de user-auth-service).
        String driverId = drivers.resolveVerifiedDriverId(keycloakId);
        if (driverId == null) {
            throw new ForbiddenOperationException("Driver must be active and have a registered vehicle");
        }

        if (departureId.equals(arrivalId)) {
            throw new IllegalArgumentException("Departure and arrival locations must be different");
        }
        if (places <= 0) {
            throw new IllegalArgumentException("Places must be greater than 0");
        }
        if (prix == null || prix.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Price must be 0 or greater");
        }

        Location departure = locations.findById(departureId)
                .orElseThrow(() -> new ResourceNotFoundException("Departure location not found: " + departureId));
        Location arrival = locations.findById(arrivalId)
                .orElseThrow(() -> new ResourceNotFoundException("Arrival location not found: " + arrivalId));

        // driverId = id interne (UUID user-auth-service) → cohérent avec l'event user.blocked
        return trips.save(Trip.builder()
                .driverId(driverId)
                .departure(departure)
                .arrival(arrival)
                .date(date)
                .places(places)
                .prix(prix)
                .status(TripStatus.PUBLISHED)
                .build());
    }
}
