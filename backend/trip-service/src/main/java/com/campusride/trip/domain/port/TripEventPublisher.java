package com.campusride.trip.domain.port;

public interface TripEventPublisher {
    void publishSeatsReserved(String bookingId, String tripId, int seats);
    void publishSeatsRejected(String bookingId, String tripId, String reason);
    void publishTripCancelled(String tripId, String driverId);
    void publishTripCompleted(String tripId, String driverId);
}
