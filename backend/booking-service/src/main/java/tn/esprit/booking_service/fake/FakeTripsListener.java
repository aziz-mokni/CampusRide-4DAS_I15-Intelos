package tn.esprit.booking_service.fake;

import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;
import tn.esprit.booking_service.config.RabbitConfig;
import tn.esprit.booking_service.event.BookingEvent;
import tn.esprit.booking_service.event.EventEnvelope;
import tn.esprit.booking_service.event.SeatsEvent;

// TEMPORAIRE : joue le rôle du service Trajets. À supprimer à l'intégration.
@Component
@RequiredArgsConstructor
public class FakeTripsListener {

    private final RabbitTemplate rabbitTemplate;

    @RabbitListener(queues = RabbitConfig.FAKE_TRIPS_QUEUE)
    public void onBookingCreated(EventEnvelope<BookingEvent> event) {
        BookingEvent booking = event.payload();
        String type = booking.seats() <= 3 ? "seats.reserved" : "seats.rejected";
        EventEnvelope<SeatsEvent> response = EventEnvelope.of(type,
                new SeatsEvent(booking.bookingId(), booking.tripId(), booking.seats()));
        rabbitTemplate.convertAndSend(RabbitConfig.EXCHANGE, type, response);
    }
}