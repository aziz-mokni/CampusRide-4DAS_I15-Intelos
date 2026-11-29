package tn.esprit.booking_service.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tn.esprit.booking_service.entity.Refund;

public interface RefundRepository extends JpaRepository<Refund, String> {
}