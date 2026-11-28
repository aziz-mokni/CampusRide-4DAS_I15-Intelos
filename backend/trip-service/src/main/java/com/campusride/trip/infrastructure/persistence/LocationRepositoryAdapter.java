package com.campusride.trip.infrastructure.persistence;

import com.campusride.trip.domain.model.Location;
import com.campusride.trip.domain.port.LocationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class LocationRepositoryAdapter implements LocationRepository {

    private final SpringDataLocationRepository repository;

    @Override
    public Location save(Location location) {
        return repository.save(LocationEntity.fromDomain(location)).toDomain();
    }

    @Override
    public Optional<Location> findById(String id) {
        return repository.findById(id).map(LocationEntity::toDomain);
    }

    @Override
    public Optional<Location> findByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(
            String campus, String ville, String adresse) {
        return repository.findFirstByCampusIgnoreCaseAndVilleIgnoreCaseAndAdresseIgnoreCase(campus, ville, adresse)
                .map(LocationEntity::toDomain);
    }

    @Override
    public List<Location> findAll() {
        return repository.findAll().stream().map(LocationEntity::toDomain).toList();
    }
}
