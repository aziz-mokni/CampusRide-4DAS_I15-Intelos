package tn.esprit.booking_service.event;

import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;
import tn.esprit.booking_service.config.RabbitConfig;
import tn.esprit.booking_service.service.BookingService;

@Component
@RequiredArgsConstructor
public class SeatsResultListener {

    private final BookingService bookingService;

    @RabbitListener(queues = RabbitConfig.SEATS_RESERVED_QUEUE)
    public void onSeatsReserved(EventEnvelope<SeatsEvent> event) {
        bookingService.applySeatsResult(event.payload().bookingId(), true);
    }

    @RabbitListener(queues = RabbitConfig.SEATS_REJECTED_QUEUE)
    public void onSeatsRejected(EventEnvelope<SeatsEvent> event) {
        bookingService.applySeatsResult(event.payload().bookingId(), false);
    }
}