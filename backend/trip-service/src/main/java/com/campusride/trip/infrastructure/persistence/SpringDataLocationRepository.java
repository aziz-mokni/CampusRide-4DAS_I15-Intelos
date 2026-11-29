package com.campusride.trip.infrastructure.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SpringDataLocationRepository extends JpaRepository<LocationEntity, String> {
    Optional<LocationEntity> findFirstByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(
            String campus, String ville, String adresse);
}
