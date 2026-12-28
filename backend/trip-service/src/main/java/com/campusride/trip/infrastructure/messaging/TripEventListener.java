package com.campusride.trip.infrastructure.messaging;

import com.campusride.trip.application.usecase.HandleTripEventUseCase;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.resilience.annotation.Retryable;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class TripEventListener {

    private final HandleTripEventUseCase handleTripEvent;

    /** Deux copies du service peuvent modifier le meme trajet : on recommence, sinon le message est perdu et la reservation reste en attente. */
    @Retryable(includes = OptimisticLockingFailureException.class, maxRetries = 20, delay = 20, jitter = 20)
    @RabbitListener(queues = RabbitConfig.QUEUE)
    public void onEvent(EventEnvelope event) {
        log.info("Event received: type={} eventId={}", event.type(), event.eventId());
        handleTripEvent.handle(event.eventId(), event.type(), event.payload());
    }
}
