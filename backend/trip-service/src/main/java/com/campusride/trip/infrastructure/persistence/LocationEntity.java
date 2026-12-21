package com.campusride.trip.infrastructure.persistence;

import com.campusride.trip.domain.model.Location;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "locations")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LocationEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false)
    private String campus;

    @Column(nullable = false)
    private String ville;

    @Column(nullable = false)
    private String adresse;

    private Double latitude;

    private Double longitude;

    public Location toDomain() {
        return Location.builder()
                .id(id)
                .campus(campus)
                .ville(ville)
                .adresse(adresse)
                .latitude(latitude)
                .longitude(longitude)
                .build();
    }

    public static LocationEntity fromDomain(Location location) {
        return LocationEntity.builder()
                .id(location.getId())
                .campus(location.getCampus())
                .ville(location.getVille())
                .adresse(location.getAdresse())
                .latitude(location.getLatitude())
                .longitude(location.getLongitude())
                .build();
    }
}
