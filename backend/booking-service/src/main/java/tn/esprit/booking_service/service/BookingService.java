package tn.esprit.booking_service.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tn.esprit.booking_service.client.StripeClient;
import tn.esprit.booking_service.client.TripClient;
import tn.esprit.booking_service.client.UserClient;
import tn.esprit.booking_service.client.UserClient.CurrentUser;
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
    private final StripeClient stripe;

    public Booking create(BookingRequest request) {
        // Un passager bloqué ne peut pas réserver (403)
        CurrentUser me = userClient.currentUser();
        if (!"ACTIVE".equals(me.status())) {
            throw new ForbiddenException("Compte bloqué : réservation impossible");
        }

        TripInfo trip = tripClient.getTrip(request.tripId());

        Booking booking = new Booking();
        booking.setTripId(request.tripId());
        booking.setPassengerId(me.id());
        booking.setSeats(request.seats());
        booking.setTotalPrice(trip.price().multiply(BigDecimal.valueOf(request.seats())));
        booking.setStatus(BookingStatus.PENDING);

        Booking saved = bookingRepository.save(booking);
        eventPublisher.bookingCreated(saved);
        return saved;
    }

    /** Reservation de l'utilisateur connecte. Celle d'un autre repond 404, sans reveler qu'elle existe. */
    public Booking findOwned(String id) {
        String me = userClient.currentUser().id();
        return bookingRepository.findById(id)
                .filter(b -> b.getPassengerId().equals(me))
                .orElseThrow(() -> new NotFoundException("Réservation introuvable : " + id));
    }

    public List<Booking> findMine() {
        return bookingRepository.findByPassengerId(userClient.currentUser().id());
    }

    /** Admin : toutes les reservations, filtres facultatifs, plus recentes d'abord. */
    public tn.esprit.booking_service.dto.BookingPage search(BookingStatus status, String tripId,
                                                           String passengerId, int page, int size) {
        org.springframework.data.jpa.domain.Specification<Booking> spec = (root, query, cb) -> cb.conjunction();
        if (status != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (tripId != null && !tripId.isBlank()) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("tripId"), tripId));
        }
        if (passengerId != null && !passengerId.isBlank()) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("passengerId"), passengerId));
        }
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(
                Math.max(page, 0),
                Math.min(Math.max(size, 1), 100),
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"));
        return tn.esprit.booking_service.dto.BookingPage.of(bookingRepository.findAll(spec, pageable));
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
        Booking booking = findOwned(id);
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
                    // Payé via Stripe : on rend l'argent. Si Stripe refuse, l'exception annule toute la transaction.
                    if (p.getStripePaymentIntentId() != null) {
                        stripe.refund(p.getStripePaymentIntentId(), "refund-" + p.getId());
                    }
                });

        eventPublisher.bookingCancelled(booking); // Trajets rendra les places
    }

    @Transactional
    public Payment pay(String id, PaymentMethod method) {
        if (method == PaymentMethod.CARD) {
            throw new ConflictException("Le paiement par carte passe par Stripe");
        }
        Booking booking = findOwned(id);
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
        eventPublisher.paymentCompleted(saved, booking.getPassengerId());
        return saved;
    }

    public Payment getPayment(String bookingId) {
        findOwned(bookingId);
        return paymentRepository.findByBookingId(bookingId)
                .orElseThrow(() -> new NotFoundException("Aucun paiement pour cette réservation"));
    }
}