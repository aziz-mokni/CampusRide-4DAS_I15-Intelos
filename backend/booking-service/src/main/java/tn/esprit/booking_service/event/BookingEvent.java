package tn.esprit.booking_service.event;

public record BookingEvent(String bookingId, String tripId, String passengerId, int seats) {}