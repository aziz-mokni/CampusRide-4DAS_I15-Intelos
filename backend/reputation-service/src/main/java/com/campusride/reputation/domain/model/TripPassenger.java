package com.campusride.reputation.domain.model;

/** A confirmed booking, kept until the trip completes: trip.completed does not say who the passengers were. */
public record TripPassenger(
        String id, // the booking id, so receiving the same event twice changes nothing
        String tripId,
        String passengerId) {
}
