package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.port.LocationRepository;

public class CreateLocationUseCase {

    private final LocationRepository locations;

    public CreateLocationUseCase(LocationRepository locations) {
        this.locations = locations;
    }

    public Location execute(String campus, String ville, String adresse) {
        String trimmedCampus = campus.trim();
        String trimmedVille = ville.trim();
        String trimmedAdresse = adresse.trim();

        return locations.findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(
                        trimmedCampus, trimmedVille, trimmedAdresse)
                .orElseGet(() -> locations.save(Location.builder()
                        .campus(trimmedCampus)
                        .ville(trimmedVille)
                        .adresse(trimmedAdresse)
                        .build()));
    }
}
