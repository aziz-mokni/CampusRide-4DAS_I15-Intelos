package com.campusride.reputation.application;

import com.campusride.reputation.application.port.*;
import com.campusride.reputation.domain.exception.ForbiddenException;
import com.campusride.reputation.domain.model.*;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class CompletedTripServiceTest {

    private final CompletedTripRepository trips = mock(CompletedTripRepository.class);
    private final TripPassengerRepository passengers = mock(TripPassengerRepository.class);
    private final CompletedTripService service = new CompletedTripService(trips, passengers);
    private final Instant now = Instant.now();

    @Test
    void recordsEachPassengerOnceAndNeverTheDriver() {
        when(passengers.findByTripId("t")).thenReturn(List.of(new TripPassenger("b1", "t", "p1"),
                new TripPassenger("b2", "t", "p1"), new TripPassenger("b3", "t", "p2"), new TripPassenger("b4", "t", "driver")));
        service.tripCompleted("t", "driver", now);
        verify(trips).save(argThat(c -> c.passengerIds().equals(List.of("p1", "p2")) && c.completedAt().equals(now)));
    }

    @Test
    void redeliveredOrPassengerlessTripIsNotRecorded() {
        service.tripCompleted("empty", "driver", now);
        when(trips.findByTripId("t")).thenReturn(Optional.of(CompletedTrip.of("t", "driver", List.of("p1"), now)));
        service.tripCompleted("t", "driver", now);
        verify(trips, never()).save(any());
    }

    @Test
    void publishingAReviewNotifiesItsTarget() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        ReviewEvents events = mock(ReviewEvents.class);
        when(trips.findByTripId("t")).thenReturn(Optional.of(CompletedTrip.of("t", "driver", List.of("p1"), now)));
        when(reviews.save(any())).thenAnswer(i -> i.getArgument(0));
        Review review = new ReviewService(reviews, trips, mock(ScoreRepository.class), events).publish("t", "p1", "driver", 5, null);
        verify(events).reviewPublished(review);
        assertEquals("driver", review.targetId());
    }

    @Test
    void onlyTheAuthorChangesAReview() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        var service = new ReviewService(reviews, trips, mock(ScoreRepository.class), mock(ReviewEvents.class));
        Review review = Review.of(CompletedTrip.of("t", "driver", List.of("p1"), now), "p1", "driver", 1, null, now);
        when(reviews.findById("r")).thenReturn(Optional.of(review));
        when(reviews.save(any())).thenAnswer(i -> i.getArgument(0));
        assertThrows(ForbiddenException.class, () -> service.edit("r", "driver", 5, null));
        assertThrows(ForbiddenException.class, () -> service.delete("r", "driver"));
        verify(reviews, never()).save(any());
        verify(reviews, never()).deleteById(any());
        assertEquals(4, service.edit("r", "p1", 4, null).rating());
    }
}
