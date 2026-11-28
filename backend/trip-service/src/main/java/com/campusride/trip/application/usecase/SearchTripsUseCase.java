package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.TripRepository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public class SearchTripsUseCase {

    private final TripRepository trips;

    public SearchTripsUseCase(TripRepository trips) {
        this.trips = trips;
    }

    public List<Trip> execute(String from, String to, LocalDate date, BigDecimal maxPrice, int page, int size) {
        return trips.searchPublished(from, to, date, maxPrice, page, size);
    }
}
