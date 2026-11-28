package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.exception.ResourceNotFoundException;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.TripRepository;

public class GetTripUseCase {

    private final TripRepository trips;

    public GetTripUseCase(TripRepository trips) {
        this.trips = trips;
    }

    public Trip execute(String id) {
        return trips.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + id));
    }
}
