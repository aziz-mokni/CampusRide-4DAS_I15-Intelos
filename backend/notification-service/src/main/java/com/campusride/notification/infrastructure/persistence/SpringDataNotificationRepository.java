package com.campusride.notification.infrastructure.persistence;

import com.campusride.notification.domain.enums.Channel;
import com.campusride.notification.domain.enums.NotificationStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface SpringDataNotificationRepository extends JpaRepository<NotificationEntity, String> {

    /** Filtres optionnels : un parametre null n'est pas pris en compte. */
    @Query("""
            select n from NotificationEntity n
            where n.userId in :userIds
              and (:status is null or n.status = :status)
              and (:channel is null or n.channel = :channel)
            """)
    List<NotificationEntity> search(@Param("userIds") Collection<String> userIds,
                                    @Param("status") NotificationStatus status,
                                    @Param("channel") Channel channel,
                                    Pageable pageable);
}
