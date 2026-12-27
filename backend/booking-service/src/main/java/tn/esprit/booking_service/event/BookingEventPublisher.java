package tn.esprit.booking_service.event;

import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tn.esprit.booking_service.config.RabbitConfig;
import tn.esprit.booking_service.entity.Booking;
import tn.esprit.booking_service.entity.Payment;

@Component
@RequiredArgsConstructor
public class BookingEventPublisher {

    private final RabbitTemplate rabbitTemplate;

    public void bookingCreated(Booking booking)   { publish("booking.created", toEvent(booking)); }
    public void bookingConfirmed(Booking booking) { publish("booking.confirmed", toEvent(booking)); }
    public void bookingRejected(Booking booking)  { publish("booking.rejected", toEvent(booking)); }
    public void bookingCancelled(Booking booking) { publish("booking.cancelled", toEvent(booking)); }

    public void paymentCompleted(Payment payment, String passengerId) {
        publish("payment.completed", new PaymentEvent(
                payment.getId(), payment.getBookingId(), passengerId, payment.getAmount(), payment.getMethod().name()));
    }

    private BookingEvent toEvent(Booking b) {
        return new BookingEvent(b.getId(), b.getTripId(), b.getPassengerId(), b.getSeats());
    }

    // Si on est dans une transaction, on n'envoie qu'APRÈS le commit :
    // sinon un autre service pourrait lire des données pas encore enregistrées.
    private void publish(String type, Object payload) {
        EventEnvelope<Object> envelope = EventEnvelope.of(type, payload);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send(envelope);
                }
            });
        } else {
            send(envelope);
        }
    }

    private void send(EventEnvelope<?> envelope) {
        rabbitTemplate.convertAndSend(RabbitConfig.EXCHANGE, envelope.type(), envelope);
    }
}