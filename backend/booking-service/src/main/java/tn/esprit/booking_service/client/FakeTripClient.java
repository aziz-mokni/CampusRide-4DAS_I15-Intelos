package tn.esprit.booking_service.client;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.exception.NotFoundException;

import java.math.BigDecimal;

// TEMPORAIRE : simule le service Trajets (prix fixe de 5,00 par place).
// Desactive avec FAKE_TRIPS_ENABLED=false (le vrai trip-service est alors interroge par RemoteTripClient).
@Component
@ConditionalOnProperty(name = "fake.trips.enabled", havingValue = "true", matchIfMissing = true)
public class FakeTripClient implements TripClient {

    @Override
    public TripInfo getTrip(String tripId) {
        if (tripId.equals("t-404")) {
            throw new NotFoundException("Trajet introuvable : " + tripId);
        }
        return new TripInfo(tripId, new BigDecimal("5.00"), 3, "PUBLISHED");
    }
}
