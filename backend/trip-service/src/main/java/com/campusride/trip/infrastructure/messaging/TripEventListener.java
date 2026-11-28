package com.campusride.trip.infrastructure.messaging;

import com.campusride.trip.application.usecase.HandleTripEventUseCase;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class TripEventListener {

    private final HandleTripEventUseCase handleTripEvent;

    @RabbitListener(queues = RabbitConfig.QUEUE)
    public void onEvent(EventEnvelope event) {
        log.info("Event received: type={} eventId={}", event.type(), event.eventId());
        handleTripEvent.handle(event.eventId(), event.type(), event.payload());
    }
}
