package tn.esprit.booking_service.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import tn.esprit.booking_service.client.StripeClient;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;
import tn.esprit.booking_service.enums.BookingStatus;
import tn.esprit.booking_service.enums.PaymentMethod;
import tn.esprit.booking_service.enums.PaymentStatus;
import tn.esprit.booking_service.event.BookingEventPublisher;
import tn.esprit.booking_service.exception.ConflictException;
import tn.esprit.booking_service.exception.NotFoundException;
import tn.esprit.booking_service.repository.BookingRepository;
import tn.esprit.booking_service.repository.PaymentRepository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class CardPaymentService {

    private final BookingRepository bookingRepository;
    private final PaymentRepository paymentRepository;
    private final BookingEventPublisher eventPublisher;
    private final StripeClient stripe;

    @Value("${stripe.currency:eur}")
    private String currency;

    @Value("${app.frontend-url:http://localhost:4200}")
    private String frontendUrl;

    public String checkout(String bookingId) {
        Booking booking = payable(bookingId);
        if (paymentRepository.findByBookingId(bookingId).isPresent()) {
            throw new ConflictException("Cette réservation est déjà payée");
        }

        var form = new LinkedMultiValueMap<String, String>();
        form.add("mode", "payment");
        form.add("client_reference_id", bookingId);
        form.add("line_items[0][quantity]", "1");
        form.add("line_items[0][price_data][currency]", currency);
        form.add("line_items[0][price_data][unit_amount]", String.valueOf(minorUnits(booking)));
        form.add("line_items[0][price_data][product_data][name]", "Réservation CampusRide");
        form.add("success_url", frontendUrl + "/bookings?paid=" + bookingId + "&session_id={CHECKOUT_SESSION_ID}");
        form.add("cancel_url", frontendUrl + "/bookings");

        try {
            return (String) stripe.createSession(form).get("url");
        } catch (RestClientException e) {
            log.warn("Stripe : {}", e.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Stripe indisponible ou refus");
        }
    }

    @Transactional
    public Payment confirm(String bookingId, String sessionId) {
        var existing = paymentRepository.findByBookingId(bookingId);
        if (existing.isPresent()) {
            return existing.get(); // page rechargée : pas de doublon
        }
        Booking booking = payable(bookingId);

        Map<?, ?> session;
        try {
            session = stripe.getSession(sessionId);
        } catch (RestClientException e) {
            log.warn("Stripe : {}", e.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Vérification Stripe impossible");
        }

        boolean valid = "paid".equals(session.get("payment_status"))
                && bookingId.equals(session.get("client_reference_id"))
                && ((Number) session.get("amount_total")).longValue() == minorUnits(booking);
        if (!valid) {
            throw new ConflictException("Paiement non confirmé par Stripe");
        }

        Payment payment = new Payment();
        payment.setBookingId(bookingId);
        payment.setAmount(booking.getTotalPrice());
        payment.setMethod(PaymentMethod.CARD);
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setPaidAt(LocalDateTime.now());

        Payment saved = paymentRepository.save(payment);
        eventPublisher.paymentCompleted(saved);
        return saved;
    }

    private Booking payable(String bookingId) {
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new NotFoundException("Réservation introuvable : " + bookingId));
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new ConflictException("La réservation doit être CONFIRMED pour être payée");
        }
        return booking;
    }

    // Le dinar a 3 décimales : 15 DT = 15000
    private long minorUnits(Booking booking) {
        int factor = "tnd".equalsIgnoreCase(currency) ? 1000 : 100;
        return booking.getTotalPrice().multiply(BigDecimal.valueOf(factor)).longValueExact();
    }
}