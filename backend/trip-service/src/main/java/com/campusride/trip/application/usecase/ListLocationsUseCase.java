package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.port.LocationRepository;

import java.util.List;

public class ListLocationsUseCase {

    private final LocationRepository locations;

    public ListLocationsUseCase(LocationRepository locations) {
        this.locations = locations;
    }

    public List<Location> execute() {
        return locations.findAll();
    }
}
