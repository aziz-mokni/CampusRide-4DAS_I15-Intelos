package com.campusride.trip.infrastructure.persistence;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Trip;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "trips")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TripEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false)
    private String driverId;

    @Column(name = "departure_date", nullable = false)
    private Instant date;

    @Column(nullable = false)
    private int places;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal prix;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TripStatus status;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "departure_id", nullable = false)
    private LocationEntity departure;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "arrival_id", nullable = false)
    private LocationEntity arrival;

    @Version
    private Long version;

    public Trip toDomain() {
        return Trip.builder()
                .id(id)
                .driverId(driverId)
                .date(date)
                .places(places)
                .prix(prix)
                .status(status)
                .departure(departure != null ? departure.toDomain() : null)
                .arrival(arrival != null ? arrival.toDomain() : null)
                .version(version)
                .build();
    }
}
