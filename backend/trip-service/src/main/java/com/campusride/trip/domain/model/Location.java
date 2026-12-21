package com.campusride.trip.domain.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Location {
    private String id;
    private String campus;
    private String ville;
    private String adresse;
    /** WGS84 point of the campus entrance; null for places created before coordinates existed. */
    private Double latitude;
    private Double longitude;
}
