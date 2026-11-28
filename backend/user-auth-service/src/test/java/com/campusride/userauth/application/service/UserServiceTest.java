package com.campusride.userauth.application.service;
import com.campusride.userauth.application.port.out.EventPublisherPort;
import com.campusride.userauth.application.port.out.UserRepositoryPort;
import com.campusride.userauth.domain.exception.UserNotFoundException;
import com.campusride.userauth.domain.model.Profile;
import com.campusride.userauth.domain.model.Role;
import com.campusride.userauth.domain.model.User;
import com.campusride.userauth.domain.model.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class UserServiceTest {

    private UserRepositoryPort users;
    private EventPublisherPort events;
    private UserService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepositoryPort.class);
        events = mock(EventPublisherPort.class);
        service = new UserService(users, events);
        // save() renvoie l'utilisateur reçu, comme le ferait la base
        when(users.save(any(User.class))).thenAnswer(i -> i.getArgument(0));
    }

    private User userWithStatus(UserStatus status) {
        Profile profile = new Profile("p1", "Nour", "Nasfi", null, "ESPRIT", null, null);
        return new User("u1", "kc-1", "nour@esprit.tn", Role.USER, status, Instant.now(), profile);
    }

    // ---------- lecture ----------

    @Test
    void getById_returnsTheUser() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findById("u1")).thenReturn(Optional.of(user));

        assertSame(user, service.getById("u1"));
    }

    @Test
    void getById_unknownUser_throwsUserNotFound() {
        when(users.findById("zzz")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class, () -> service.getById("zzz"));
    }

    @Test
    void getByKeycloakId_unknownUser_throwsUserNotFound() {
        when(users.findByKeycloakId("kc-zzz")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class, () -> service.getByKeycloakId("kc-zzz"));
    }

    @Test
    void list_delegatesToTheRepository() {
        List<User> page = List.of(userWithStatus(UserStatus.ACTIVE));
        when(users.findAll(0, 20)).thenReturn(page);

        assertSame(page, service.list(0, 20));
    }

    @Test
    void count_delegatesToTheRepository() {
        when(users.count()).thenReturn(7L);

        assertEquals(7L, service.count());
    }

    // ---------- changement de statut ----------

    @Test
    void changeStatus_toBlocked_savesAndPublishesUserBlocked() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findById("u1")).thenReturn(Optional.of(user));

        User result = service.changeStatus("u1", UserStatus.BLOCKED);

        assertEquals(UserStatus.BLOCKED, result.getStatus());
        verify(users).save(user);
        verify(events).publishUserBlocked(user);
    }

    @Test
    void changeStatus_sameStatus_doesNothing() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findById("u1")).thenReturn(Optional.of(user));

        service.changeStatus("u1", UserStatus.ACTIVE);

        verify(users, never()).save(any(User.class));
        verify(events, never()).publishUserBlocked(any(User.class));
    }

    @Test
    void changeStatus_reactivation_savesWithoutPublishingEvent() {
        User user = userWithStatus(UserStatus.BLOCKED);
        when(users.findById("u1")).thenReturn(Optional.of(user));

        User result = service.changeStatus("u1", UserStatus.ACTIVE);

        assertEquals(UserStatus.ACTIVE, result.getStatus());
        verify(users).save(user);
        verify(events, never()).publishUserBlocked(any(User.class));
    }

    @Test
    void changeStatus_unknownUser_throwsUserNotFound() {
        when(users.findById("zzz")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class,
                () -> service.changeStatus("zzz", UserStatus.BLOCKED));
        verify(events, never()).publishUserBlocked(any(User.class));
    }
}