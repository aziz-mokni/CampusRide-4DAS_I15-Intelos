package com.campusride.notification.application.usecase;

import com.campusride.notification.domain.exception.ForbiddenOperationException;
import com.campusride.notification.domain.exception.ResourceNotFoundException;
import com.campusride.notification.domain.model.Notification;
import com.campusride.notification.domain.port.NotificationRepository;
import java.util.Collection;

public class DeleteNotificationUseCase {

    private final NotificationRepository notifications;

    public DeleteNotificationUseCase(NotificationRepository notifications) {
        this.notifications = notifications;
    }

    public void execute(String notificationId, Collection<String> userIds) {
        Notification n = notifications.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification " + notificationId + " not found"));
        if (!n.belongsToAny(userIds)) {
            throw new ForbiddenOperationException("This notification belongs to another user");
        }
        notifications.deleteById(notificationId);
    }
}
