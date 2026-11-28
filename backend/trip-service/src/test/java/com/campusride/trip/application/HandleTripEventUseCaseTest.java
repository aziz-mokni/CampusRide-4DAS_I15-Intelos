package com.campusride.trip.application;

import com.campusride.trip.application.usecase.HandleTripEventUseCase;
import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.ProcessedEventRepository;
import com.campusride.trip.domain.port.TripEventPublisher;
import com.campusride.trip.domain.port.TripRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class HandleTripEventUseCaseTest {

    @Mock
    private ProcessedEventRepository processedEvents;
    @Mock
    private TripRepository tripRepository;
    @Mock
    private TripEventPublisher eventPublisher;

    private HandleTripEventUseCase useCase;

    private Trip sampleTrip(int places) {
        return Trip.builder()
                .id("t-42")
                .driverId("driver-1")
                .date(Instant.parse("2026-12-20T08:00:00Z"))
                .places(places)
                .prix(new BigDecimal("5.00"))
                .status(TripStatus.PUBLISHED)
                .departure(Location.builder().id("loc-1").campus("ESPRIT").ville("Ariana").adresse("Ghazela").build())
                .arrival(Location.builder().id("loc-2").campus("INSAT").ville("Tunis").adresse("Centre Urbain").build())
                .build();
    }

    @BeforeEach
    void setUp() {
        useCase = new HandleTripEventUseCase(processedEvents, tripRepository, eventPublisher);
    }

    @Test
    void bookingCreatedReservesSeatsAndPublishesSeatsReserved() {
        Trip trip = sampleTrip(2);
        when(processedEvents.existsByEventId("ev-1")).thenReturn(false);
        when(tripRepository.findById("t-42")).thenReturn(Optional.of(trip));
        when(tripRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        useCase.handle("ev-1", "booking.created", Map.of("bookingId", "b-101", "tripId", "t-42", "seats", 2));

        assertEquals(0, trip.getPlaces());
        assertEquals(TripStatus.FULL, trip.getStatus());
        verify(eventPublisher).publishSeatsReserved("b-101", "t-42", 2);
        verify(processedEvents).markProcessed("ev-1");
    }

    @Test
    void bookingCreatedWhenNotEnoughSeatsPublishesSeatsRejected() {
        Trip trip = sampleTrip(1);
        when(processedEvents.existsByEventId("ev-2")).thenReturn(false);
        when(tripRepository.findById("t-42")).thenReturn(Optional.of(trip));

        useCase.handle("ev-2", "booking.created", Map.of("bookingId", "b-102", "tripId", "t-42", "seats", 3));

        assertEquals(1, trip.getPlaces());
        verify(tripRepository, never()).save(any());
        verify(eventPublisher).publishSeatsRejected(eq("b-102"), eq("t-42"), anyString());
        verify(processedEvents).markProcessed("ev-2");
    }

    @Test
    void duplicateEventIdIsIgnored() {
        when(processedEvents.existsByEventId("ev-1")).thenReturn(true);

        useCase.handle("ev-1", "booking.created", Map.of("bookingId", "b-101", "tripId", "t-42", "seats", 1));

        verifyNoInteractions(tripRepository, eventPublisher);
        verify(processedEvents, never()).markProcessed(any());
    }

    @Test
    void bookingCancelledReleasesSeatsAndReopensFullTrip() {
        Trip trip = sampleTrip(1);
        trip.reserveSeats(1);
        when(processedEvents.existsByEventId("ev-3")).thenReturn(false);
        when(tripRepository.findById("t-42")).thenReturn(Optional.of(trip));
        when(tripRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        useCase.handle("ev-3", "booking.cancelled", Map.of("tripId", "t-42", "seats", 1));

        assertEquals(1, trip.getPlaces());
        assertEquals(TripStatus.PUBLISHED, trip.getStatus());
        verify(tripRepository).save(trip);
        verify(processedEvents).markProcessed("ev-3");
    }

    @Test
    void userBlockedCancelsAllActiveDriverTripsAndPublishesEvents() {
        Trip trip = sampleTrip(3);
        when(processedEvents.existsByEventId("ev-4")).thenReturn(false);
        when(tripRepository.findActiveByDriverId("driver-1")).thenReturn(List.of(trip));
        when(tripRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        useCase.handle("ev-4", "user.blocked", Map.of("userId", "driver-1"));

        assertEquals(TripStatus.CANCELLED, trip.getStatus());
        verify(eventPublisher).publishTripCancelled("t-42", "driver-1");
        verify(processedEvents).markProcessed("ev-4");
    }
}
