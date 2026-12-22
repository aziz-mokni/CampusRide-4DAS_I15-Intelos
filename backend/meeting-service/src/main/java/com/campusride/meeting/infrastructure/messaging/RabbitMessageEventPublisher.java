package com.campusride.meeting.infrastructure.messaging;

import com.campusride.meeting.domain.port.MessageEventPublisher;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class RabbitMessageEventPublisher implements MessageEventPublisher {

    private final RabbitTemplate rabbit;

    /** Evenement "message.received" : le service Notifications cree une notification IN_APP pour userId. */
    @Override
    public void messageReceived(String recipientId, String conversationId, String preview) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("userId", recipientId);
        payload.put("conversationId", conversationId);
        payload.put("preview", preview);
        EventEnvelope event = new EventEnvelope(UUID.randomUUID().toString(), "message.received",
                Instant.now().toString(), payload);
        rabbit.convertAndSend(RabbitConfig.EXCHANGE, event.type(), event);
    }
}
