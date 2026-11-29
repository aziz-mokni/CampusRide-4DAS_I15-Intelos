package com.campusride.trip.application.usecase;

import com.campusride.trip.domain.exception.BusinessConflictException;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.ProcessedEventRepository;
import com.campusride.trip.domain.port.TripEventPublisher;
import com.campusride.trip.domain.port.TripRepository;
import lombok.extern.slf4j.Slf4j;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Traite les evenements RabbitMQ recus par trip-service :
 * booking.created, booking.cancelled et user.blocked.
 * Idempotent grace a l'eventId.
 */
@Slf4j
public class HandleTripEventUseCase {

    private final ProcessedEventRepository processedEvents;
    private final TripRepository trips;
    private final TripEventPublisher events;

    public HandleTripEventUseCase(ProcessedEventRepository processedEvents,
                                  TripRepository trips,
                                  TripEventPublisher events) {
        this.processedEvents = processedEvents;
        this.trips = trips;
        this.events = events;
    }

    public void handle(String eventId, String eventType, Map<String, Object> payload) {
        if (eventType == null || eventType.isBlank()) {
            log.warn("Event {} ignored: no type", eventId);
            return;
        }
        if (eventId != null && processedEvents.existsByEventId(eventId)) {
            log.info("Event {} already processed, ignored (idempotence)", eventId);
            return;
        }

        Map<String, Object> data = payload == null ? Map.of() : payload;
        switch (eventType.trim()) {
            case "booking.created" -> handleBookingCreated(data);
            case "booking.cancelled" -> handleBookingCancelled(data);
            case "user.blocked" -> handleUserBlocked(data);
            default -> {
                log.warn("Event {} ignored: unsupported type '{}'", eventId, eventType);
                return;
            }
        }

        if (eventId != null) {
            processedEvents.markProcessed(eventId);
        }
    }

    private void handleBookingCreated(Map<String, Object> data) {
        String bookingId = readString(data.get("bookingId"));
        String tripId = readString(data.get("tripId"));
        int seats = readInt(data.get("seats"), 0);

        if (bookingId == null || tripId == null) {
            log.warn("booking.created ignored: missing bookingId or tripId in {}", data.keySet());
            return;
        }

        Optional<Trip> maybeTrip = trips.findById(tripId);
        if (maybeTrip.isEmpty()) {
            events.publishSeatsRejected(bookingId, tripId, "Trip not found");
            return;
        }

        Trip trip = maybeTrip.get();
        try {
            trip.reserveSeats(seats);
            trips.save(trip);
            events.publishSeatsReserved(bookingId, tripId, seats);
        } catch (BusinessConflictException | IllegalArgumentException e) {
            events.publishSeatsRejected(bookingId, tripId, e.getMessage());
        }
    }

    private void handleBookingCancelled(Map<String, Object> data) {
        String tripId = readString(data.get("tripId"));
        int seats = readInt(data.get("seats"), 0);
        if (tripId == null || seats <= 0) {
            log.warn("booking.cancelled ignored: invalid tripId or seats in {}", data.keySet());
            return;
        }
        trips.findById(tripId).ifPresent(trip -> {
            if (trip.releaseSeats(seats)) {
                trips.save(trip);
            }
        });
    }

    private void handleUserBlocked(Map<String, Object> data) {
        String userId = readString(data.get("userId"));
        if (userId == null) {
            userId = readString(data.get("id"));
        }
        if (userId == null) {
            log.warn("user.blocked ignored: missing userId in {}", data.keySet());
            return;
        }
        List<Trip> activeTrips = trips.findActiveByDriverId(userId);
        for (Trip trip : activeTrips) {
            trip.cancel();
            Trip saved = trips.save(trip);
            events.publishTripCancelled(saved.getId(), saved.getDriverId());
        }
    }

    private String readString(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? null : text;
    }

    private int readInt(Object value, int defaultValue) {
        if (value instanceof Number num) {
            return num.intValue();
        }
        if (value != null) {
            try {
                return Integer.parseInt(String.valueOf(value).trim());
            } catch (NumberFormatException ignored) {
                return defaultValue;
            }
        }
        return defaultValue;
    }
}
