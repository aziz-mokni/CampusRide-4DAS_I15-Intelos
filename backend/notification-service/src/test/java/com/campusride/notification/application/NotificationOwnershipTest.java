package com.campusride.notification.application;

import com.campusride.notification.application.usecase.DeleteNotificationUseCase;
import com.campusride.notification.application.usecase.GetNotificationUseCase;
import com.campusride.notification.application.usecase.ListNotificationsUseCase;
import com.campusride.notification.application.usecase.MarkNotificationAsReadUseCase;
import com.campusride.notification.domain.enums.Channel;
import com.campusride.notification.domain.enums.NotificationStatus;
import com.campusride.notification.domain.enums.NotificationType;
import com.campusride.notification.domain.exception.ForbiddenOperationException;
import com.campusride.notification.domain.model.Notification;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Un utilisateur a deux identifiants : l'id Keycloak (JWT) et l'id interne USERS (evenements).
 * Il doit voir les notifications enregistrees sous l'un ou l'autre, et jamais celles des autres.
 */
class NotificationOwnershipTest {

    private static final String SARA_KEYCLOAK = "kc-sara";
    private static final String SARA_USERS = "users-sara";
    private static final Set<String> SARA = Set.of(SARA_KEYCLOAK, SARA_USERS);
    private static final Set<String> SAMI = Set.of("kc-sami", "users-sami");

    private HandleEventUseCaseTest.InMemoryNotifications notifications;
    private Notification fromEvent;
    private Notification fromAdmin;

    @BeforeEach
    void setUp() {
        notifications = new HandleEventUseCaseTest.InMemoryNotifications();
        fromEvent = notifications.save(inApp(SARA_USERS, NotificationType.BOOKING_CONFIRMED));   // evenement RabbitMQ
        fromAdmin = notifications.save(inApp(SARA_KEYCLOAK, NotificationType.BOOKING_CONFIRMED)); // cree par l'admin
        notifications.save(inApp("users-sami", NotificationType.TRIP_CANCELLED));
    }

    private Notification inApp(String userId, NotificationType type) {
        return Notification.builder().userId(userId).type(type).channel(Channel.IN_APP)
                .status(NotificationStatus.SENT).message("m").createdAt(Instant.now()).build();
    }

    @Test
    void list_returnsNotificationsStoredUnderEitherIdentifier() {
        List<Notification> result = new ListNotificationsUseCase(notifications)
                .execute(SARA, null, Channel.IN_APP, 0, 20);

        assertEquals(2, result.size());
        assertTrue(result.contains(fromEvent));
        assertTrue(result.contains(fromAdmin));
    }

    @Test
    void get_eventNotificationIsReadableWithBothIdentifiers() {
        assertSame(fromEvent, new GetNotificationUseCase(notifications).execute(fromEvent.getId(), SARA));
    }

    @Test
    void get_otherUserIsForbidden() {
        assertThrows(ForbiddenOperationException.class,
                () -> new GetNotificationUseCase(notifications).execute(fromEvent.getId(), SAMI));
    }

    @Test
    void markAsRead_worksOnEventNotification() {
        Notification read = new MarkNotificationAsReadUseCase(notifications).execute(fromEvent.getId(), SARA);
        assertEquals(NotificationStatus.READ, read.getStatus());
    }

    @Test
    void delete_otherUserIsForbiddenAndNothingIsDeleted() {
        assertThrows(ForbiddenOperationException.class,
                () -> new DeleteNotificationUseCase(notifications).execute(fromEvent.getId(), SAMI));
        assertTrue(notifications.findById(fromEvent.getId()).isPresent());
    }
}
