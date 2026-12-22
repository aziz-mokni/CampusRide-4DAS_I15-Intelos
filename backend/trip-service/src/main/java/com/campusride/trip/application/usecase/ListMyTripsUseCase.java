package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.DriverDirectory;
import com.campusride.trip.domain.port.TripRepository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Liste les trajets du conducteur connecté, tous statuts confondus (ou filtrés par statut). */
public class ListMyTripsUseCase {

    private final TripRepository trips;
    private final DriverDirectory drivers;

    public ListMyTripsUseCase(TripRepository trips, DriverDirectory drivers) {
        this.trips = trips;
        this.drivers = drivers;
    }

    public List<Trip> execute(String keycloakId, String from, String to, LocalDate date,
                              BigDecimal maxPrice, TripStatus status, int page, int size) {
        if (keycloakId == null || keycloakId.isBlank()) {
            return List.of();
        }
        String driverId = drivers.resolveUserId(keycloakId);
        if (driverId == null || driverId.isBlank()) {
            return List.of();
        }
        return trips.searchByDriver(driverId, from, to, date, maxPrice, status, page, size);
    }
}
