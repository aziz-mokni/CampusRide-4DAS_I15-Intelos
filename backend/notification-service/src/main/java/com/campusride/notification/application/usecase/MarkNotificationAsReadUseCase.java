package com.campusride.notification.application.usecase;

import com.campusride.notification.domain.exception.ForbiddenOperationException;
import com.campusride.notification.domain.exception.ResourceNotFoundException;
import com.campusride.notification.domain.model.Notification;
import com.campusride.notification.domain.port.NotificationRepository;
import java.util.Collection;

public class MarkNotificationAsReadUseCase {

    private final NotificationRepository notifications;

    public MarkNotificationAsReadUseCase(NotificationRepository notifications) {
        this.notifications = notifications;
    }

    public Notification execute(String notificationId, Collection<String> userIds) {
        Notification n = notifications.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification " + notificationId + " not found"));
        if (!n.belongsToAny(userIds)) {
            throw new ForbiddenOperationException("This notification belongs to another user");
        }
        n.markAsRead();
        return notifications.save(n);
    }
}
