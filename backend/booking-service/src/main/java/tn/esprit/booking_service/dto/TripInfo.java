package tn.esprit.booking_service.dto;

import java.math.BigDecimal;

public record TripInfo(String id, BigDecimal price, int places, String status) {}