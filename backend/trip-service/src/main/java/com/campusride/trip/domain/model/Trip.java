package com.campusride.trip.domain.model;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.BusinessConflictException;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Trip {
    private String id;
    private String driverId;
    private Instant date;
    private int places;
    private BigDecimal prix;
    private TripStatus status;
    private Location departure;
    private Location arrival;
    private Long version;

    public boolean belongsTo(String userId) {
        return this.driverId != null && this.driverId.equals(userId);
    }

    public boolean isClosed() {
        return this.status == TripStatus.CANCELLED || this.status == TripStatus.COMPLETED;
    }

    public void reserveSeats(int seatsToReserve) {
        if (seatsToReserve <= 0) {
            throw new IllegalArgumentException("Seats to reserve must be positive");
        }
        if (this.status != TripStatus.PUBLISHED) {
            throw new BusinessConflictException("Trip is not open for booking (status: " + this.status + ")");
        }
        if (this.places < seatsToReserve) {
            throw new BusinessConflictException("Not enough seats available");
        }
        this.places -= seatsToReserve;
        if (this.places == 0) {
            this.status = TripStatus.FULL;
        }
    }

    public boolean releaseSeats(int seatsToRelease) {
        if (seatsToRelease <= 0 || isClosed()) {
            return false;
        }
        this.places += seatsToRelease;
        if (this.status == TripStatus.FULL && this.places > 0) {
            this.status = TripStatus.PUBLISHED;
        }
        return true;
    }

    public void updateDetails(Instant newDate, Integer newPlaces, BigDecimal newPrix,
                              Location newDeparture, Location newArrival) {
        ensureModifiable();
        if (newDate != null) {
            this.date = newDate;
        }
        if (newPlaces != null) {
            if (newPlaces < 0) {
                throw new IllegalArgumentException("Places cannot be negative");
            }
            this.places = newPlaces;
            this.status = (this.places == 0) ? TripStatus.FULL : TripStatus.PUBLISHED;
        }
        if (newPrix != null) {
            if (newPrix.compareTo(BigDecimal.ZERO) < 0) {
                throw new IllegalArgumentException("Price cannot be negative");
            }
            this.prix = newPrix;
        }
        if (newDeparture != null) {
            this.departure = newDeparture;
        }
        if (newArrival != null) {
            this.arrival = newArrival;
        }
    }

    public void cancel() {
        ensureModifiable();
        this.status = TripStatus.CANCELLED;
    }

    public void complete() {
        ensureModifiable();
        this.status = TripStatus.COMPLETED;
    }

    private void ensureModifiable() {
        if (isClosed()) {
            throw new BusinessConflictException("Trip cannot be modified when status is " + this.status);
        }
    }
}
