package com.campusride.reputation.infrastructure.persistence;

import com.campusride.reputation.application.port.TripPassengerRepository;
import com.campusride.reputation.domain.model.TripPassenger;
import org.springframework.data.repository.Repository;

interface MongoTripPassengerRepository extends Repository<TripPassenger, String>, TripPassengerRepository {
}
