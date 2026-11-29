package tn.esprit.booking_service.event;

import java.time.Instant;
import java.util.UUID;

public record EventEnvelope<T>(String eventId, String type, String occurredAt, T payload) {

    public static <T> EventEnvelope<T> of(String type, T payload) {
        return new EventEnvelope<>(UUID.randomUUID().toString(), type, Instant.now().toString(), payload);
    }
}