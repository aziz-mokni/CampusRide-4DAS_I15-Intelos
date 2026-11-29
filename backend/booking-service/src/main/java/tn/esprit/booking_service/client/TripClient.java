package tn.esprit.booking_service.client;

import tn.esprit.booking_service.dto.TripInfo;

public interface TripClient {
    TripInfo getTrip(String tripId);
}