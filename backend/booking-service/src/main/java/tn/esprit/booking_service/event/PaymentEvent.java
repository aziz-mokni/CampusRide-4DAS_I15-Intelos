package tn.esprit.booking_service.event;

import java.math.BigDecimal;

public record PaymentEvent(String paymentId, String bookingId, String passengerId, BigDecimal amount, String method) {}