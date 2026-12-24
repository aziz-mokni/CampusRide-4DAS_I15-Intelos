package tn.esprit.booking_service.controller;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.service.CardPaymentService;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/bookings/{id}/payment")
@RequiredArgsConstructor
public class CardPaymentController {

    private final CardPaymentService cardPaymentService;

    @PostMapping("/checkout")
    public Map<String, String> checkout(@PathVariable String id) {
        return Map.of("url", cardPaymentService.checkout(id));
    }

    @PostMapping("/confirm")
    public Payment confirm(@PathVariable String id, @RequestParam String sessionId) {
        return cardPaymentService.confirm(id, sessionId);
    }
}