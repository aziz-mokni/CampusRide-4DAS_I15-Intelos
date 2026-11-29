package tn.esprit.booking_service.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tn.esprit.booking_service.entity.Payment;

import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, String> {
    Optional<Payment> findByBookingId(String bookingId);
}