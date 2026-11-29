package com.campusride.trip.domain.port;

import com.campusride.trip.domain.model.Location;

import java.util.List;
import java.util.Optional;

public interface LocationRepository {
    Location save(Location location);
    Optional<Location> findById(String id);
    Optional<Location> findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(
            String campus, String ville, String adresse);
    List<Location> findAll();
}
