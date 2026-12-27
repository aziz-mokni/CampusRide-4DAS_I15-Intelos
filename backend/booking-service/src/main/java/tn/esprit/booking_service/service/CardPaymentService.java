package tn.esprit.booking_service.service;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import tn.esprit.booking_service.client.StripeClient;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.enums.BookingStatus;
import tn.esprit.booking_service.enums.PaymentMethod;
import tn.esprit.booking_service.enums.PaymentStatus;
import tn.esprit.booking_service.event.BookingEventPublisher;
import tn.esprit.booking_service.exception.ConflictException;
import tn.esprit.booking_service.repository.PaymentRepository;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CardPaymentService {

    private final BookingService bookingService;
    private final PaymentRepository paymentRepository;
    private final BookingEventPublisher eventPublisher;
    private final StripeClient stripe;

    /** Minimum accepté par Stripe : 0,50 €. */
    private static final long MIN_CENTS = 50;

    // Notre compte Stripe n'accepte pas le dinar : le prix en DT est débité en euros, à ce taux fixe (1 DT = x €)
    @Value("${stripe.eur-rate}")
    private BigDecimal eurRate;

    @Value("${app.frontend-url:http://localhost:4200}")
    private String frontendUrl;

    public String checkout(String bookingId) {
        Booking booking = payable(bookingId);
        if (paymentRepository.findByBookingId(bookingId).isPresent()) {
            throw new ConflictException("Cette réservation est déjà payée");
        }
        long cents = euroCents(booking);
        if (cents < MIN_CENTS) {
            throw new ConflictException("Montant trop faible pour un paiement par carte : payez en espèces");
        }

        var form = new LinkedMultiValueMap<String, String>();
        form.add("mode", "payment");
        form.add("client_reference_id", bookingId);
        form.add("line_items[0][quantity]", "1");
        form.add("line_items[0][price_data][currency]", "eur");
        form.add("line_items[0][price_data][unit_amount]", String.valueOf(cents));
        form.add("line_items[0][price_data][product_data][name]", "Réservation CampusRide");
        form.add("line_items[0][price_data][product_data][description]",
                booking.getTotalPrice() + " DT, au taux de 1 DT = " + eurRate + " €");
        form.add("success_url", frontendUrl + "/bookings?paid=" + bookingId + "&session_id={CHECKOUT_SESSION_ID}");
        form.add("cancel_url", frontendUrl + "/bookings");

        return (String) stripe.createSession(form).get("url");
    }

    @Transactional
    public Payment confirm(String bookingId, String sessionId) {
        bookingService.findOwned(bookingId); // avant tout : ne pas renvoyer le paiement d'un autre
        var existing = paymentRepository.findByBookingId(bookingId);
        if (existing.isPresent()) {
            return existing.get(); // page rechargée : pas de doublon
        }
        Booking booking = payable(bookingId);

        Map<?, ?> session = stripe.getSession(sessionId);
        boolean valid = "paid".equals(session.get("payment_status"))
                && bookingId.equals(session.get("client_reference_id"))
                && ((Number) session.get("amount_total")).longValue() == euroCents(booking);
        if (!valid) {
            throw new ConflictException("Paiement non confirmé par Stripe");
        }

        Payment payment = new Payment();
        payment.setBookingId(bookingId);
        payment.setAmount(booking.getTotalPrice());
        payment.setMethod(PaymentMethod.CARD);
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setPaidAt(LocalDateTime.now());
        payment.setStripePaymentIntentId((String) session.get("payment_intent"));

        Payment saved = paymentRepository.save(payment);
        eventPublisher.paymentCompleted(saved, booking.getPassengerId());
        return saved;
    }

    private Booking payable(String bookingId) {
        Booking booking = bookingService.findOwned(bookingId);
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new ConflictException("La réservation doit être CONFIRMED pour être payée");
        }
        return booking;
    }

    private long euroCents(Booking booking) {
        return booking.getTotalPrice().multiply(eurRate).movePointRight(2)
                .setScale(0, RoundingMode.HALF_UP).longValueExact();
    }
}