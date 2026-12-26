package com.campusride.reputation.application.port;

import com.campusride.reputation.domain.model.TripPassenger;

import java.util.List;

public interface TripPassengerRepository {
    TripPassenger save(TripPassenger passenger);
    void deleteById(String bookingId);
    List<TripPassenger> findByTripId(String tripId);
}
