package com.campusride.userauth.infrastructure.persistence;

import com.campusride.userauth.domain.model.UserStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserJpaRepository extends JpaRepository<UserEntity, String> {
    boolean existsByEmail(String email);
    boolean existsByVehiclesPlateNumber(String plateNumber);
    Optional<UserEntity> findByKeycloakId(String keycloakId);

    @Query("""
            select u from UserEntity u join u.profile p
            where u.status = :status
              and u.vehicles is not empty
              and (lower(concat(p.firstName, ' ', p.lastName)) like lower(concat('%', :q, '%'))
                or lower(concat(p.lastName, ' ', p.firstName)) like lower(concat('%', :q, '%')))
            order by p.firstName, p.lastName
            """)
    List<UserEntity> searchDrivers(@Param("q") String q, @Param("status") UserStatus status, Pageable pageable);
}
