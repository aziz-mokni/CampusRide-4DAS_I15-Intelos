package com.campusride.trip.infrastructure.messaging;

import com.campusride.trip.domain.port.TripEventPublisher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class RabbitTripEventPublisher implements TripEventPublisher {

    private final RabbitTemplate rabbitTemplate;

    @Override
    public void publishSeatsReserved(String bookingId, String tripId, int seats) {
        publish("seats.reserved", Map.of(
                "bookingId", bookingId,
                "tripId", tripId,
                "seats", seats
        ));
    }

    @Override
    public void publishSeatsRejected(String bookingId, String tripId, String reason) {
        publish("seats.rejected", Map.of(
                "bookingId", bookingId,
                "tripId", tripId,
                "reason", reason
        ));
    }

    @Override
    public void publishTripCancelled(String tripId, String driverId) {
        publish("trip.cancelled", Map.of(
                "tripId", tripId,
                "driverId", driverId,
                "userId", driverId
        ));
    }

    @Override
    public void publishTripCompleted(String tripId, String driverId) {
        publish("trip.completed", Map.of(
                "tripId", tripId,
                "driverId", driverId,
                "userId", driverId
        ));
    }

    private void publish(String type, Map<String, Object> payload) {
        EventEnvelope envelope = new EventEnvelope(
                UUID.randomUUID().toString(),
                type,
                Instant.now().toString(),
                payload
        );
        rabbitTemplate.convertAndSend(RabbitConfig.EXCHANGE, type, envelope);
        log.info("Event published: type={} eventId={}", type, envelope.eventId());
    }
}
