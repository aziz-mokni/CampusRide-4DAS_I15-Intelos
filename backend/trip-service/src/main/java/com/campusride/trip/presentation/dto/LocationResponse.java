package com.campusride.trip.presentation.dto;

import com.campusride.trip.domain.model.Location;

public record LocationResponse(
        String id,
        String campus,
        String ville,
        String adresse
) {
    public static LocationResponse from(Location location) {
        return new LocationResponse(
                location.getId(),
                location.getCampus(),
                location.getVille(),
                location.getAdresse()
        );
    }
}
