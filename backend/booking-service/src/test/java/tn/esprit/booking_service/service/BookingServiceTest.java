package tn.esprit.booking_service.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tn.esprit.booking_service.client.StripeClient;
import tn.esprit.booking_service.client.TripClient;
import tn.esprit.booking_service.client.UserClient;
import tn.esprit.booking_service.client.UserClient.CurrentUser;
import tn.esprit.booking_service.dto.BookingRequest;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.enums.BookingStatus;
import tn.esprit.booking_service.enums.PaymentMethod;
import tn.esprit.booking_service.event.BookingEventPublisher;
import tn.esprit.booking_service.exception.ForbiddenException;
import tn.esprit.booking_service.exception.NotFoundException;
import tn.esprit.booking_service.repository.BookingRepository;
import tn.esprit.booking_service.repository.PaymentRepository;
import tn.esprit.booking_service.repository.RefundRepository;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BookingServiceTest {

    @Mock BookingRepository bookingRepository;
    @Mock PaymentRepository paymentRepository;
    @Mock RefundRepository refundRepository;
    @Mock TripClient tripClient;
    @Mock UserClient userClient;
    @Mock StripeClient stripe;
    @Mock BookingEventPublisher eventPublisher;

    @InjectMocks BookingService bookingService;

    @Test
    void refusesBookingWhenPassengerIsBlocked() {
        when(userClient.currentUser()).thenReturn(new CurrentUser("u-1", "BLOCKED"));

        assertThrows(ForbiddenException.class,
                () -> bookingService.create(new BookingRequest("t-1", 1)));

        verifyNoInteractions(tripClient, bookingRepository, eventPublisher);
    }

    @Test
    void createsPendingBookingWhenPassengerIsActive() {
        when(userClient.currentUser()).thenReturn(new CurrentUser("u-1", "ACTIVE"));
        when(tripClient.getTrip("t-1"))
                .thenReturn(new TripInfo("t-1", new BigDecimal("5.00"), 3, "PUBLISHED"));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));

        Booking booking = bookingService.create(new BookingRequest("t-1", 2));

        assertEquals("u-1", booking.getPassengerId()); // vient du JWT
        assertEquals(BookingStatus.PENDING, booking.getStatus());
        assertEquals(new BigDecimal("10.00"), booking.getTotalPrice());
        verify(eventPublisher).bookingCreated(booking);
    }

    @Test
    void someoneElsesBookingIsNotFoundForEveryOperation() {
        Booking other = new Booking();
        other.setPassengerId("u-2");
        other.setStatus(BookingStatus.CONFIRMED);
        when(userClient.currentUser()).thenReturn(new CurrentUser("u-1", "ACTIVE"));
        when(bookingRepository.findById("b-1")).thenReturn(Optional.of(other));

        assertThrows(NotFoundException.class, () -> bookingService.findOwned("b-1"));
        assertThrows(NotFoundException.class, () -> bookingService.cancel("b-1"));
        assertThrows(NotFoundException.class, () -> bookingService.pay("b-1", PaymentMethod.CASH));
        assertThrows(NotFoundException.class, () -> bookingService.getPayment("b-1"));
        var card = new CardPaymentService(bookingService, paymentRepository, eventPublisher, stripe);
        assertThrows(NotFoundException.class, () -> card.checkout("b-1"));
        assertThrows(NotFoundException.class, () -> card.confirm("b-1", "cs_1"));

        assertEquals(BookingStatus.CONFIRMED, other.getStatus());
        verifyNoInteractions(paymentRepository, eventPublisher, stripe);
    }
}
