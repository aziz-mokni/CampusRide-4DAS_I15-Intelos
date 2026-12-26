package com.campusride.reputation.infrastructure.messaging;

import com.campusride.reputation.application.port.ModerationEvents;
import com.campusride.reputation.application.port.ReviewEvents;
import com.campusride.reputation.domain.model.Review;
import com.campusride.reputation.domain.model.Sanction;
import com.campusride.reputation.domain.model.SanctionType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.UUID;

@Component
class RabbitModerationEvents implements ModerationEvents, ReviewEvents {

    static final String EXCHANGE = "covoiturage.events";
    private static final Logger log = LoggerFactory.getLogger(RabbitModerationEvents.class);

    private static final DateTimeFormatter END = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZoneId.of("Africa/Tunis"));

    /** Envelope shared by all services. */
    record EventEnvelope(String eventId, String type, String occurredAt, Map<String, Object> payload) {}

    @Configuration
    static class Config {
        @Bean
        TopicExchange eventsExchange() {
            return new TopicExchange(EXCHANGE, true, false);
        }

        @Bean
        JacksonJsonMessageConverter jsonMessageConverter() {
            return new JacksonJsonMessageConverter();
        }
    }

    private final RabbitTemplate rabbit;

    RabbitModerationEvents(RabbitTemplate rabbit) {
        this.rabbit = rabbit;
    }

    @Override
    public void sanctionApplied(Sanction s) {
        // "type" is printed as is by the notification template: "Une sanction ({{type}}) a ete appliquee..."
        String label = (s.type() == SanctionType.SUSPENSION ? "suspension jusqu'au " + END.format(s.endDate()) : "avertissement")
                + (s.reason() == null || s.reason().isBlank() ? "" : " : " + s.reason().trim());
        send("sanction.applied", Map.of("userId", s.userId(), "sanctionId", s.id(),
                "sanctionType", s.type().name(), "type", label));
    }

    @Override
    public void blockRequested(Sanction s) {
        send("block.requested", Map.of("userId", s.userId(), "sanctionId", s.id()));
    }

    @Override
    public void reviewPublished(Review r) {
        send("review.published", Map.of("targetId", r.targetId(), "tripId", r.tripId(), "reviewId", r.id()));
    }

    private void send(String type, Map<String, Object> payload) {
        try {
            rabbit.convertAndSend(EXCHANGE, type, new EventEnvelope(
                    UUID.randomUUID().toString(), type, Instant.now().toString(), payload));
        } catch (AmqpException e) {
            // ponytail: lost if RabbitMQ is down (no outbox, like the other services); the sanction or review itself is saved.
            log.error("{} not published {}: {}", type, payload, e.getMessage());
        }
    }
}
