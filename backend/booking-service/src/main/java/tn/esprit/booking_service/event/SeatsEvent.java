package tn.esprit.booking_service.event;

public record SeatsEvent(String bookingId, String tripId, int seats) {}