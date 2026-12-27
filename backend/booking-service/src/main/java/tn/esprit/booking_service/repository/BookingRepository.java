package tn.esprit.booking_service.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import tn.esprit.booking_service.entity.Booking;

import java.util.List;

public interface BookingRepository extends JpaRepository<Booking, String>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Booking> {
    List<Booking> findByPassengerId(String passengerId);
}