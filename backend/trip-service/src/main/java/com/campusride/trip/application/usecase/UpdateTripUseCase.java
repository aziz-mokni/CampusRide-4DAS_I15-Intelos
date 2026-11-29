package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.ForbiddenOperationException;
import com.campusride.trip.domain.exception.ResourceNotFoundException;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.DriverDirectory;
import com.campusride.trip.domain.port.LocationRepository;
import com.campusride.trip.domain.port.TripEventPublisher;
import com.campusride.trip.domain.port.TripRepository;

import java.math.BigDecimal;
import java.time.Instant;

public class UpdateTripUseCase {

    private final TripRepository trips;
    private final LocationRepository locations;
    private final TripEventPublisher events;
    private final DriverDirectory drivers;

    public UpdateTripUseCase(TripRepository trips,
                             LocationRepository locations,
                             TripEventPublisher events,
                             DriverDirectory drivers) {
        this.trips = trips;
        this.locations = locations;
        this.events = events;
        this.drivers = drivers;
    }

    public Trip execute(String tripId, String requesterId, boolean isAdmin,
                        Instant date, Integer places, BigDecimal prix,
                        String departureId, String arrivalId, TripStatus targetStatus) {
        Trip trip = trips.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));

        if (!isAdmin) {
            // En mode réel, résout l'id interne (UUID user-auth-service) correspondant au JWT.
            // En mode mock, retourne le keycloakId tel quel.
            String effectiveRequesterId = drivers.resolveUserId(requesterId);
            if (!trip.belongsTo(effectiveRequesterId)) {
                throw new ForbiddenOperationException("Only the trip driver or an admin can modify this trip");
            }
        }

        Location departure = departureId == null ? null : locations.findById(departureId)
                .orElseThrow(() -> new ResourceNotFoundException("Departure location not found: " + departureId));
        Location arrival = arrivalId == null ? null : locations.findById(arrivalId)
                .orElseThrow(() -> new ResourceNotFoundException("Arrival location not found: " + arrivalId));

        if (date != null || places != null || prix != null || departure != null || arrival != null) {
            trip.updateDetails(date, places, prix, departure, arrival);
            if (trip.getDeparture() != null && trip.getArrival() != null
                    && trip.getDeparture().getId().equals(trip.getArrival().getId())) {
                throw new IllegalArgumentException("Departure and arrival locations must be different");
            }
        }

        if (targetStatus != null) {
            if (targetStatus == TripStatus.CANCELLED) {
                trip.cancel();
                Trip saved = trips.save(trip);
                events.publishTripCancelled(saved.getId(), saved.getDriverId());
                return saved;
            }
            if (targetStatus == TripStatus.COMPLETED) {
                trip.complete();
                Trip saved = trips.save(trip);
                events.publishTripCompleted(saved.getId(), saved.getDriverId());
                return saved;
            }
            throw new IllegalArgumentException("Status can only transition to CANCELLED or COMPLETED");
        }

        return trips.save(trip);
    }
}
