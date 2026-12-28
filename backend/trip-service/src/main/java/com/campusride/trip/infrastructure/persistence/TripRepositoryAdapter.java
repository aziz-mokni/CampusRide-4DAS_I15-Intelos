package com.campusride.trip.infrastructure.persistence;

import com.campusride.trip.domain.enums.TripStatus;
import com.campusride.trip.domain.model.Trip;
import com.campusride.trip.domain.port.TripRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class TripRepositoryAdapter implements TripRepository {

    /** The ?date= filter means a calendar day on campus, not in UTC. */
    private static final ZoneId CAMPUS_ZONE = ZoneId.of("Africa/Tunis");

    private final SpringDataTripRepository tripRepository;
    private final SpringDataLocationRepository locationRepository;

    @Override
    @Transactional
    public Trip save(Trip trip) {
        LocationEntity departureRef = locationRepository.findById(trip.getDeparture().getId())
                .orElseThrow(() -> new IllegalStateException("Departure location not found: " + trip.getDeparture().getId()));
        LocationEntity arrivalRef = locationRepository.findById(trip.getArrival().getId())
                .orElseThrow(() -> new IllegalStateException("Arrival location not found: " + trip.getArrival().getId()));

        TripEntity entity = TripEntity.builder()
                .id(trip.getId())
                .driverId(trip.getDriverId())
                .date(trip.getDate())
                .places(trip.getPlaces())
                .prix(trip.getPrix())
                .status(trip.getStatus())
                .departure(departureRef)
                .arrival(arrivalRef)
                .version(trip.getVersion())
                .build();

        return tripRepository.save(entity).toDomain();
    }

    @Override
    public Optional<Trip> findById(String id) {
        return tripRepository.findById(id).map(TripEntity::toDomain);
    }

    @Override
    public List<Trip> searchPublished(String from, String to, LocalDate date, BigDecimal maxPrice, int page, int size) {
        return findWithSpec(
                buildSearchSpec(from, to, date, maxPrice, null, TripStatus.PUBLISHED, true),
                page, size, Sort.by("date").ascending());
    }

    @Override
    public List<Trip> searchByDriver(String driverId, String from, String to, LocalDate date,
                                     BigDecimal maxPrice, TripStatus status, int page, int size) {
        if (driverId == null || driverId.isBlank()) {
            return List.of();
        }
        return findWithSpec(
                buildSearchSpec(from, to, date, maxPrice, driverId, status, false),
                page, size, Sort.by("date").descending());
    }

    private List<Trip> findWithSpec(Specification<TripEntity> spec, int page, int size, Sort sort) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        return tripRepository.findAll(spec, PageRequest.of(safePage, safeSize, sort))
                .stream()
                .map(TripEntity::toDomain)
                .toList();
    }

    private Specification<TripEntity> buildSearchSpec(String from, String to, LocalDate date,
                                                      BigDecimal maxPrice, String driverId, TripStatus status,
                                                      boolean futureOnly) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (futureOnly) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("date"), Instant.now()));
            }
            if (driverId != null && !driverId.isBlank()) {
                predicates.add(cb.equal(root.get("driverId"), driverId));
            }
            if (from != null && !from.isBlank()) {
                String pattern = "%" + from.trim().toLowerCase() + "%";
                var dep = root.get("departure");
                predicates.add(cb.or(
                        cb.like(cb.lower(dep.get("campus")), pattern),
                        cb.like(cb.lower(dep.get("ville")), pattern),
                        cb.like(cb.lower(dep.get("adresse")), pattern)
                ));
            }
            if (to != null && !to.isBlank()) {
                String pattern = "%" + to.trim().toLowerCase() + "%";
                var arr = root.get("arrival");
                predicates.add(cb.or(
                        cb.like(cb.lower(arr.get("campus")), pattern),
                        cb.like(cb.lower(arr.get("ville")), pattern),
                        cb.like(cb.lower(arr.get("adresse")), pattern)
                ));
            }
            if (date != null) {
                Instant start = date.atStartOfDay(CAMPUS_ZONE).toInstant();
                Instant end = date.plusDays(1).atStartOfDay(CAMPUS_ZONE).toInstant();
                predicates.add(cb.greaterThanOrEqualTo(root.get("date"), start));
                predicates.add(cb.lessThan(root.get("date"), end));
            }
            if (maxPrice != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("prix"), maxPrice));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    @Override
    public List<Trip> findActiveByDriverId(String driverId) {
        return tripRepository.findByDriverIdAndStatusIn(driverId, List.of(TripStatus.PUBLISHED, TripStatus.FULL))
                .stream()
                .map(TripEntity::toDomain)
                .toList();
    }
}
