package tn.esprit.booking_service.client;

import org.springframework.stereotype.Component;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.exception.NotFoundException;

import java.math.BigDecimal;

@Component
public class FakeTripClient implements TripClient {

    @Override
    public TripInfo getTrip(String tripId) {
        if (tripId.equals("t-404")) {
            throw new NotFoundException("Trajet introuvable : " + tripId);
        }
        return new TripInfo(tripId, new BigDecimal("5.00"), 3, "PUBLISHED");
    }
}