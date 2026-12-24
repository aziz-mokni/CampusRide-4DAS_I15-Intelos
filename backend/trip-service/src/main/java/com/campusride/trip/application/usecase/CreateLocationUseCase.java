package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.port.LocationRepository;

public class CreateLocationUseCase {

    private final LocationRepository locations;

    public CreateLocationUseCase(LocationRepository locations) {
        this.locations = locations;
    }

    /**
     * Idempotent on (campus, ville, adresse). Coordinates only fill a place that has none yet:
     * once set, another driver cannot move a shared place.
     */
    public Location execute(String campus, String ville, String adresse, Double latitude, Double longitude) {
        if ((latitude == null) != (longitude == null)) {
            throw new IllegalArgumentException("Latitude and longitude must be given together");
        }
        String trimmedCampus = campus == null ? "" : campus.trim();
        String trimmedVille = ville.trim();
        String trimmedAdresse = adresse.trim();

        return locations.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(
                        trimmedCampus, trimmedVille, trimmedAdresse)
                .map(existing -> {
                    if (latitude == null || existing.getLatitude() != null) return existing;
                    existing.setLatitude(latitude);
                    existing.setLongitude(longitude);
                    return locations.save(existing);
                })
                .orElseGet(() -> locations.save(Location.builder()
                        .campus(trimmedCampus)
                        .ville(trimmedVille)
                        .adresse(trimmedAdresse)
                        .latitude(latitude)
                        .longitude(longitude)
                        .build()));
    }
}
