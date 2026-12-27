package tn.esprit.booking_service.client;

import feign.FeignException;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tn.esprit.booking_service.client.TripsApi.TripPayload;
import tn.esprit.booking_service.dto.TripInfo;
import tn.esprit.booking_service.exception.NotFoundException;

/** Vrai client du service Trajets (OpenFeign), actif quand FAKE_TRIPS_ENABLED=false. */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "fake.trips.enabled", havingValue = "false")
public class RemoteTripClient implements TripClient {

    private final TripsApi trips;
    private final RemoteCalls remote;

    @Override
    public TripInfo getTrip(String tripId) {
        try {
            TripPayload trip = remote.call("trips", () -> trips.trip(tripId));
            if (trip != null) {
                return new TripInfo(trip.id(), trip.prix(), trip.places(), trip.status());
            }
        } catch (FeignException.NotFound e) {
            // trajet inconnu : refuse ci-dessous
        }
        throw new NotFoundException("Trajet introuvable : " + tripId);
    }
}
