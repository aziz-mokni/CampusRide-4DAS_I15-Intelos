package com.campusride.trip.domain;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.exception.BusinessConflictException;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class TripTest {

    private Trip sampleTrip(int places) {
        return Trip.builder()
                .id("t-1")
                .driverId("driver-1")
                .date(Instant.parse("2026-12-01T08:00:00Z"))
                .places(places)
                .prix(new BigDecimal("4.50"))
                .status(TripStatus.PUBLISHED)
                .departure(Location.builder().id("loc-1").campus("ESPRIT").ville("Ariana").adresse("Ghazela").build())
                .arrival(Location.builder().id("loc-2").campus("INSAT").ville("Tunis").adresse("Centre Urbain").build())
                .build();
    }

    @Test
    void reserveSeatsDecrementsPlacesAndMarksFullWhenZero() {
        Trip trip = sampleTrip(2);

        trip.reserveSeats(2);

        assertEquals(0, trip.getPlaces());
        assertEquals(TripStatus.FULL, trip.getStatus());
    }

    @Test
    void reserveSeatsThrowsConflictWhenNotEnoughSeats() {
        Trip trip = sampleTrip(1);

        assertThrows(BusinessConflictException.class, () -> trip.reserveSeats(2));
        assertEquals(1, trip.getPlaces());
        assertEquals(TripStatus.PUBLISHED, trip.getStatus());
    }

    @Test
    void releaseSeatsReopensFullTrip() {
        Trip trip = sampleTrip(1);
        trip.reserveSeats(1);
        assertEquals(TripStatus.FULL, trip.getStatus());

        boolean released = trip.releaseSeats(1);

        assertTrue(released);
        assertEquals(1, trip.getPlaces());
        assertEquals(TripStatus.PUBLISHED, trip.getStatus());
    }

    @Test
    void cancelledTripCannotBeModifiedOrReserved() {
        Trip trip = sampleTrip(3);
        trip.cancel();

        assertEquals(TripStatus.CANCELLED, trip.getStatus());
        assertThrows(BusinessConflictException.class, () -> trip.reserveSeats(1));
        assertThrows(BusinessConflictException.class, () ->
                trip.updateDetails(null, 2, null, null, null));
        assertFalse(trip.releaseSeats(1));
    }
}
