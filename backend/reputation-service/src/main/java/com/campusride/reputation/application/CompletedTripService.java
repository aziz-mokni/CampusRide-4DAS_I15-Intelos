package com.campusride.reputation.application;

import com.campusride.reputation.application.port.CompletedTripRepository;
import com.campusride.reputation.application.port.TripPassengerRepository;
import com.campusride.reputation.domain.exception.ConflictException;
import com.campusride.reputation.domain.exception.NotFoundException;
import com.campusride.reputation.domain.model.CompletedTrip;
import com.campusride.reputation.domain.model.TripPassenger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

/** Completed trips, recorded from the trip and booking events (or by hand with POST /completed-trips). */
@Service
public class CompletedTripService {

    private static final Logger log = LoggerFactory.getLogger(CompletedTripService.class);

    private final CompletedTripRepository trips;
    private final TripPassengerRepository passengers;

    public CompletedTripService(CompletedTripRepository trips, TripPassengerRepository passengers) {
        this.trips = trips;
        this.passengers = passengers;
    }

    public void passengerConfirmed(String bookingId, String tripId, String passengerId) {
        passengers.save(new TripPassenger(bookingId, tripId, passengerId));
    }

    public void passengerCancelled(String bookingId) {
        passengers.deleteById(bookingId);
    }

    /** From trip.completed: opens the reviews between the driver and the passengers still booked. */
    public void tripCompleted(String tripId, String driverId, Instant completedAt) {
        if (trips.findByTripId(tripId).isPresent()) return; // already recorded
        List<String> passengerIds = passengers.findByTripId(tripId).stream()
                .map(TripPassenger::passengerId).distinct().filter(id -> !id.equals(driverId)).toList();
        if (passengerIds.isEmpty()) {
            // Nobody to review. Not recorded, so POST still works for a trip booked before these events were followed.
            log.info("Trip {} completed without known passengers: no reviews to open", tripId);
            return;
        }
        trips.save(CompletedTrip.of(tripId, driverId, passengerIds, completedAt));
    }

    public CompletedTrip record(String tripId, String driverId, List<String> passengerIds, Instant completedAt) {
        if (trips.findByTripId(tripId).isPresent()) {
            throw new ConflictException("Trip " + tripId + " is already recorded as completed");
        }
        return trips.save(CompletedTrip.of(tripId, driverId, passengerIds, completedAt));
    }

    public CompletedTrip get(String tripId) {
        return trips.findByTripId(tripId)
                .orElseThrow(() -> new NotFoundException("Completed trip " + tripId + " not found"));
    }

    public void delete(String tripId) {
        get(tripId);
        trips.deleteByTripId(tripId);
    }
}
