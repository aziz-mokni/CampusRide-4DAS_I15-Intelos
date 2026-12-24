package tn.esprit.booking_service.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tn.esprit.booking_service.client.TripClient;
import tn.esprit.booking_service.client.UserClient;
import tn.esprit.booking_service.dto.BookingRequest;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.entity.Refund;
import tn.esprit.booking_service.enums.BookingStatus;
import tn.esprit.booking_service.enums.PaymentMethod;
import tn.esprit.booking_service.enums.PaymentStatus;
import tn.esprit.booking_service.event.BookingEventPublisher;
import tn.esprit.booking_service.exception.ConflictException;
import tn.esprit.booking_service.exception.ForbiddenException;
import tn.esprit.booking_service.exception.NotFoundException;
import tn.esprit.booking_service.repository.BookingRepository;
import tn.esprit.booking_service.repository.PaymentRepository;
import tn.esprit.booking_service.repository.RefundRepository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class BookingService {

    private final BookingRepository bookingRepository;
    private final PaymentRepository paymentRepository;
    private final RefundRepository refundRepository;
    private final TripClient tripClient;
    private final UserClient userClient;
    private final BookingEventPublisher eventPublisher;

    public Booking create(BookingRequest request) {
        // Un passager bloqué ne peut pas réserver (403)
        if (!"ACTIVE".equals(userClient.currentUserStatus())) {
            throw new ForbiddenException("Compte bloqué : réservation impossible");
        }

        TripInfo trip = tripClient.getTrip(request.tripId());

        Booking booking = new Booking();
        booking.setTripId(request.tripId());
        booking.setPassengerId(request.passengerId());
        booking.setSeats(request.seats());
        booking.setTotalPrice(trip.price().multiply(BigDecimal.valueOf(request.seats())));
        booking.setStatus(BookingStatus.PENDING);

        Booking saved = bookingRepository.save(booking);
        eventPublisher.bookingCreated(saved);
        return saved;
    }

    public Booking findById(String id) {
        return bookingRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Réservation introuvable : " + id));
    }

    public List<Booking> findByPassenger(String passengerId) {
        return bookingRepository.findByPassengerId(passengerId);
    }

    // Appelée par la saga (réponse de Trajets). Idempotente.
    @Transactional
    public void applySeatsResult(String bookingId, boolean reserved) {
        bookingRepository.findById(bookingId).ifPresent(booking -> {
            if (booking.getStatus() != BookingStatus.PENDING) {
                return; // événement déjà traité : on ignore
            }
            if (reserved) {
                booking.setStatus(BookingStatus.CONFIRMED);
                eventPublisher.bookingConfirmed(booking);
            } else {
                booking.setStatus(BookingStatus.REJECTED);
                eventPublisher.bookingRejected(booking);
            }
        });
    }

    @Transactional
    public void cancel(String id) {
        Booking booking = findById(id);
        if (booking.getStatus() == BookingStatus.CANCELLED
                || booking.getStatus() == BookingStatus.COMPLETED
                || booking.getStatus() == BookingStatus.REJECTED) {
            throw new ConflictException("Cette réservation ne peut plus être annulée");
        }
        booking.setStatus(BookingStatus.CANCELLED);

        paymentRepository.findByBookingId(id)
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .ifPresent(p -> {
                    p.setStatus(PaymentStatus.REFUNDED);
                    Refund refund = new Refund();
                    refund.setPaymentId(p.getId());
                    refund.setAmount(p.getAmount());
                    refund.setReason("Réservation annulée");
                    refundRepository.save(refund);
                });

        eventPublisher.bookingCancelled(booking); // Trajets rendra les places
    }

    @Transactional
    public Payment pay(String id, PaymentMethod method) {
        if (method == PaymentMethod.CARD) {
            throw new ConflictException("Le paiement par carte passe par Stripe");
        }
        Booking booking = findById(id);
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new ConflictException("La réservation doit être CONFIRMED pour être payée");
        }
        if (paymentRepository.findByBookingId(id).isPresent()) {
            throw new ConflictException("Cette réservation est déjà payée");
        }
        Payment payment = new Payment();
        payment.setBookingId(id);
        payment.setAmount(booking.getTotalPrice());
        payment.setMethod(method);
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setPaidAt(LocalDateTime.now());

        Payment saved = paymentRepository.save(payment);
        eventPublisher.paymentCompleted(saved);
        return saved;
    }

    public Payment getPayment(String bookingId) {
        findById(bookingId);
        return paymentRepository.findByBookingId(bookingId)
                .orElseThrow(() -> new NotFoundException("Aucun paiement pour cette réservation"));
    }
}