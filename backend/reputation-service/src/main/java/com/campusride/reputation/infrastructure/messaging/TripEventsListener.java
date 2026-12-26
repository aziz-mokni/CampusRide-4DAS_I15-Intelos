package com.campusride.reputation.infrastructure.messaging;

import com.campusride.reputation.application.CompletedTripService;
import com.campusride.reputation.infrastructure.messaging.RabbitModerationEvents.EventEnvelope;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.stream.Stream;

/**
 * Bookings tells who travels, Trips tells when the trip is over: together they open the reviews.
 * One queue for the three events, so they are handled in the order they were sent.
 * No processed-event table: handling any of them twice gives the same result.
 */
@Component
class TripEventsListener {

    static final String QUEUE = "reputation.trip-events";
    private static final Logger log = LoggerFactory.getLogger(TripEventsListener.class);

    @Configuration
    static class Config {
        @Bean
        Declarables tripEventsQueue(TopicExchange eventsExchange) {
            Queue queue = new Queue(QUEUE, true);
            return new Declarables(Stream.concat(Stream.of(queue),
                    Stream.of("booking.confirmed", "booking.cancelled", "trip.completed")
                            .<Binding>map(key -> BindingBuilder.bind(queue).to(eventsExchange).with(key))).toList());
        }
    }

    private final CompletedTripService trips;

    TripEventsListener(CompletedTripService trips) {
        this.trips = trips;
    }

    /** An unusable message is logged and dropped: throwing would make RabbitMQ redeliver it forever. */
    @RabbitListener(queues = QUEUE)
    void on(EventEnvelope event) {
        if (event.type() == null) {
            log.warn("Event {} ignored: no type", event.eventId());
            return;
        }
        switch (event.type()) {
            case "booking.confirmed" -> {
                if (has(event, "bookingId", "tripId", "passengerId")) {
                    trips.passengerConfirmed(text(event, "bookingId"), text(event, "tripId"), text(event, "passengerId"));
                }
            }
            case "booking.cancelled" -> {
                if (has(event, "bookingId")) trips.passengerCancelled(text(event, "bookingId"));
            }
            case "trip.completed" -> {
                if (has(event, "tripId", "driverId")) {
                    trips.tripCompleted(text(event, "tripId"), text(event, "driverId"), occurredAt(event));
                }
            }
            default -> log.warn("Event {} ignored: unsupported type {}", event.eventId(), event.type());
        }
    }

    private static boolean has(EventEnvelope event, String... keys) {
        for (String key : keys) {
            if (text(event, key).isBlank()) {
                log.warn("{} {} ignored: no {}", event.type(), event.eventId(), key);
                return false;
            }
        }
        return true;
    }

    private static String text(EventEnvelope event, String key) {
        Map<String, Object> payload = event.payload();
        Object value = payload == null ? null : payload.get(key);
        return value == null ? "" : value.toString();
    }

    /** Starts the review period; the time of reception is close enough when the sender gave none. */
    private static Instant occurredAt(EventEnvelope event) {
        try {
            return event.occurredAt() == null ? Instant.now() : Instant.parse(event.occurredAt());
        } catch (DateTimeParseException e) {
            return Instant.now();
        }
    }
}
