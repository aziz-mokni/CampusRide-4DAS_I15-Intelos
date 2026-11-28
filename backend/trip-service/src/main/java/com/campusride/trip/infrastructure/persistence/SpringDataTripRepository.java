package com.campusride.trip.infrastructure.persistence;

import com.campusride.trip.domain.enums.TripStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;

public interface SpringDataTripRepository extends JpaRepository<TripEntity, String>, JpaSpecificationExecutor<TripEntity> {
    List<TripEntity> findByDriverIdAndStatusIn(String driverId, List<TripStatus> statuses);
}
