package tn.esprit.booking_service.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tn.esprit.booking_service.dto.BookingRequest;
import tn.esprit.booking_service.dto.PaymentRequest;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.service.BookingService;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/v1/bookings")
@RequiredArgsConstructor
public class BookingController {

    private final BookingService bookingService;

    @PostMapping
    public ResponseEntity<Booking> create(@Valid @RequestBody BookingRequest request) {
        Booking saved = bookingService.create(request);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/bookings/" + saved.getId()))
                .body(saved);
    }

    @GetMapping("/{id}")
    public Booking getById(@PathVariable String id) {
        return bookingService.findById(id);
    }

    // Provisoire : plus tard, le passager viendra du JWT
    @GetMapping("/me")
    public List<Booking> myBookings(@RequestParam String passengerId) {
        return bookingService.findByPassenger(passengerId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String id) {
        bookingService.cancel(id);
    }

    @PostMapping("/{id}/payment")
    public ResponseEntity<Payment> pay(@PathVariable String id,
                                       @Valid @RequestBody PaymentRequest request) {
        Payment payment = bookingService.pay(id, request.method());
        return ResponseEntity.created(URI.create("/api/v1/bookings/" + id + "/payment"))
                .body(payment);
    }

    @GetMapping("/{id}/payment")
    public Payment getPayment(@PathVariable String id) {
        return bookingService.getPayment(id);
    }
}