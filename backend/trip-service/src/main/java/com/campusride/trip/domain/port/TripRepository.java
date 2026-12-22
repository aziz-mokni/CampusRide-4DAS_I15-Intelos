package com.campusride.trip.domain.port;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Trip;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TripRepository {
    Trip save(Trip trip);
    Optional<Trip> findById(String id);
    List<Trip> searchPublished(String from, String to, LocalDate date, BigDecimal maxPrice, int page, int size);
    List<Trip> searchByDriver(String driverId, String from, String to, LocalDate date, BigDecimal maxPrice, TripStatus status, int page, int size);
    List<Trip> findActiveByDriverId(String driverId);
}
