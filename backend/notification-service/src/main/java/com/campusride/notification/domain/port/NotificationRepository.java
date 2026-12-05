package com.campusride.notification.domain.port;

import com.campusride.notification.domain.enums.Channel;
import com.campusride.notification.domain.enums.NotificationStatus;
import com.campusride.notification.domain.model.Notification;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface NotificationRepository {
    Notification save(Notification notification);
    Optional<Notification> findById(String id);
    /** Notifications dont le destinataire est l'un des identifiants donnes. */
    List<Notification> findByUserIds(Collection<String> userIds, NotificationStatus status, Channel channel, int page, int size);
    void deleteById(String id);
}
