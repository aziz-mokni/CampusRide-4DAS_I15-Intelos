package com.campusride.trip.infrastructure.messaging;

import com.campusride.trip.application.usecase.HandleTripEventUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.resilience.annotation.EnableResilientMethods;

import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Deux copies de trip-service modifient le meme trajet : l'evenement est rejoue, pas perdu. */
class TripEventListenerTest {

    @EnableResilientMethods
    static class Config {}

    @Test
    void retriesWhenAnotherCopyUpdatedTheTrip() {
        HandleTripEventUseCase useCase = mock(HandleTripEventUseCase.class);
        doThrow(new OptimisticLockingFailureException("conflit")).doThrow(new OptimisticLockingFailureException("conflit"))
                .doNothing().when(useCase).handle(any(), any(), any());
        try (var context = new AnnotationConfigApplicationContext()) {
            context.registerBean(HandleTripEventUseCase.class, () -> useCase);
            context.register(Config.class, TripEventListener.class);
            context.refresh();
            context.getBean(TripEventListener.class).onEvent(new EventEnvelope("e1", "booking.created", null, Map.of()));
        }
        verify(useCase, times(3)).handle(any(), any(), any());
    }
}
