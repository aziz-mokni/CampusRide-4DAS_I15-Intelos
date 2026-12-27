package tn.esprit.booking_service.dto;

import org.springframework.data.domain.Page;
import tn.esprit.booking_service.entity.Booking;

import java.util.List;

public record BookingPage(List<Booking> items, long total, int page, int size, int totalPages) {

    public static BookingPage of(Page<Booking> p) {
        return new BookingPage(p.getContent(), p.getTotalElements(), p.getNumber(), p.getSize(), p.getTotalPages());
    }
}