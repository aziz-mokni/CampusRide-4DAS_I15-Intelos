package com.campusride.reputation.infrastructure.messaging;

import com.campusride.reputation.application.port.ModerationEvents;
import com.campusride.reputation.domain.model.Sanction;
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
import java.util.Map;
import java.util.UUID;

@Component
class RabbitModerationEvents implements ModerationEvents {

    static final String EXCHANGE = "covoiturage.events";
    private static final Logger log = LoggerFactory.getLogger(RabbitModerationEvents.class);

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
        String label = "avertissement" + (s.reason() == null || s.reason().isBlank() ? "" : " : " + s.reason().trim());
        send("sanction.applied", Map.of("userId", s.userId(), "sanctionId", s.id(),
                "sanctionType", s.type().name(), "type", label));
    }

    @Override
    public void blockRequested(Sanction s) {
        send("block.requested", Map.of("userId", s.userId(), "sanctionId", s.id()));
    }

    private void send(String type, Map<String, Object> payload) {
        try {
            rabbit.convertAndSend(EXCHANGE, type, new EventEnvelope(
                    UUID.randomUUID().toString(), type, Instant.now().toString(), payload));
        } catch (AmqpException e) {
            // ponytail: lost if RabbitMQ is down (no outbox, like the other services); the sanction itself is saved.
            log.error("{} not published for user {}: {}", type, payload.get("userId"), e.getMessage());
        }
    }
}
