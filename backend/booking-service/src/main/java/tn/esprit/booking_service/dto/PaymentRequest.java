package tn.esprit.booking_service.dto;

import jakarta.validation.constraints.NotNull;
import tn.esprit.booking_service.enums.PaymentMethod;

public record PaymentRequest(@NotNull PaymentMethod method) {}