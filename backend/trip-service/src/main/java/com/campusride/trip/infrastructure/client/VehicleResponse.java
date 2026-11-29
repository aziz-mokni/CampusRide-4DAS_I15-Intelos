package com.campusride.trip.infrastructure.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record VehicleResponse(
        String id,
        String brand,
        String model,
        String color,
        String plateNumber,
        int seats
) {
}
