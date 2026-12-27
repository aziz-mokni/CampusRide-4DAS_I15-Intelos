package tn.esprit.booking_service.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.repository.BookingRepository;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BookingServiceSearchTest {

    @Mock BookingRepository bookingRepository;
    @InjectMocks BookingService bookingService;

    @Test
    void searchReturnsThePageContent() {
        when(bookingRepository.findAll(ArgumentMatchers.<Specification<Booking>>any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(new Booking(), new Booking()), PageRequest.of(0, 20), 2));

        var page = bookingService.search(null, null, null, 0, 20);

        assertEquals(2, page.items().size());
        assertEquals(2, page.total());
    }
}