package com.campusride.userauth.application.service;
import com.campusride.userauth.domain.exception.UserBlockedException;
import com.campusride.userauth.application.port.in.CreateUserCommand;
import com.campusride.userauth.application.port.in.UpdateProfileCommand;
import com.campusride.userauth.application.port.out.EventPublisherPort;
import com.campusride.userauth.application.port.out.IdentityProviderPort;
import com.campusride.userauth.application.port.out.UserRepositoryPort;
import com.campusride.userauth.domain.exception.EmailAlreadyUsedException;
import com.campusride.userauth.domain.exception.UserNotFoundException;
import com.campusride.userauth.domain.exception.WrongPasswordException;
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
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
    private IdentityProviderPort identity;
    private UserService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepositoryPort.class);
        events = mock(EventPublisherPort.class);
        identity = mock(IdentityProviderPort.class);
        service = new UserService(users, events, identity);
        // save() renvoie l'utilisateur reçu, comme le ferait la base
        when(users.save(any(User.class))).thenAnswer(i -> i.getArgument(0));
    }

    private User userWithStatus(UserStatus status) {
        Profile profile = new Profile("p1", "Nour", "Nasfi", null, "ESPRIT", null, null);
        return new User("u1", "kc-1", "nour@esprit.tn", Role.USER, status, Instant.now(), profile);
    }

    // ---------- création ----------

    @Test
    void create_newUser_savesAnActiveUserAndPublishesUserRegistered() {
        CreateUserCommand command = new CreateUserCommand("kc-9", "nour@esprit.tn", null, "Nour",
                "Nasfi", "22111222", "ESPRIT", null, "bio");

        User created = service.create(command);

        assertNotNull(created.getId());
        assertNotNull(created.getCreatedAt());
        assertEquals("kc-9", created.getKeycloakId());
        assertEquals("nour@esprit.tn", created.getEmail());
        assertEquals(Role.USER, created.getRole());
        assertEquals(UserStatus.ACTIVE, created.getStatus());
        assertEquals("Nour", created.getProfile().getFirstName());
        assertEquals("Nasfi", created.getProfile().getLastName());
        assertEquals("ESPRIT", created.getProfile().getUniversity());
        verify(users).save(created);
        verify(events).publishUserRegistered(created);
    }

    @Test
    void create_duplicateEmail_throwsAndSavesNothing() {
        when(users.existsByEmail("nour@esprit.tn")).thenReturn(true);
        CreateUserCommand command = new CreateUserCommand("kc-9", "nour@esprit.tn", null, "Nour",
                "Nasfi", null, "ESPRIT", null, null);

        assertThrows(EmailAlreadyUsedException.class, () -> service.create(command));

        verify(users, never()).save(any(User.class));
        verify(events, never()).publishUserRegistered(any(User.class));
    }

    @Test
    void create_withPassword_createsTheKeycloakAccountAndLinksIt() {
        when(identity.createAccount("sami@esprit.tn", "secret123", "Sami", "Ben")).thenReturn("kc-new");
        CreateUserCommand command = new CreateUserCommand("kc-admin", "sami@esprit.tn", "secret123",
                "Sami", "Ben", null, null, null, null);

        User created = service.create(command);

        assertEquals("kc-new", created.getKeycloakId());
        assertEquals("sami@esprit.tn", created.getEmail());
    }

    @Test
    void create_withPassword_saveFails_deletesTheKeycloakAccount() {
        when(identity.createAccount(any(), any(), any(), any())).thenReturn("kc-new");
        when(users.save(any(User.class))).thenThrow(new RuntimeException("db down"));
        CreateUserCommand command = new CreateUserCommand("kc-admin", "sami@esprit.tn", "secret123",
                "Sami", "Ben", null, null, null, null);

        assertThrows(RuntimeException.class, () -> service.create(command));

        verify(identity).deleteAccount("kc-new");
    }

    // ---------- suppression ----------

    @Test
    void delete_byOwner_deletesTheKeycloakAccountAndTheProfile() {
        when(users.findById("u1")).thenReturn(Optional.of(userWithStatus(UserStatus.ACTIVE)));

        service.delete("u1");

        verify(identity).deleteAccount("kc-1");
        verify(identity, never()).disableAccount(any());
        verify(users).deleteById("u1");
    }

    @Test
    void deleteByAdmin_disablesTheKeycloakAccountAndDeletesTheProfile() {
        when(users.findById("u1")).thenReturn(Optional.of(userWithStatus(UserStatus.ACTIVE)));

        service.deleteByAdmin("u1");

        verify(identity).disableAccount("kc-1");
        verify(identity, never()).deleteAccount(any());
        verify(users).deleteById("u1");
    }

    @Test
    void deleteByAdmin_unknownUser_throwsNotFound() {
        when(users.findById("x")).thenReturn(Optional.empty());

        assertThrows(UserNotFoundException.class, () -> service.deleteByAdmin("x"));
        verify(identity, never()).disableAccount(any());
    }

    // ---------- mot de passe ----------

    @Test
    void changePassword_rightCurrentPassword_setsTheNewOne() {
        when(users.findByKeycloakId("kc-1")).thenReturn(Optional.of(userWithStatus(UserStatus.ACTIVE)));
        when(identity.checkPassword("nour@esprit.tn", "ancien123")).thenReturn(true);

        service.changePassword("kc-1", "ancien123", "nouveau123");

        verify(identity).setPassword("kc-1", "nouveau123");
    }

    @Test
    void changePassword_wrongCurrentPassword_throwsAndKeepsThePassword() {
        when(users.findByKeycloakId("kc-1")).thenReturn(Optional.of(userWithStatus(UserStatus.ACTIVE)));
        when(identity.checkPassword("nour@esprit.tn", "faux")).thenReturn(false);

        assertThrows(WrongPasswordException.class, () -> service.changePassword("kc-1", "faux", "nouveau123"));
        verify(identity, never()).setPassword(any(), any());
    }

    @Test
    void changePassword_blockedUser_isRefused() {
        when(users.findByKeycloakId("kc-1")).thenReturn(Optional.of(userWithStatus(UserStatus.BLOCKED)));

        assertThrows(UserBlockedException.class, () -> service.changePassword("kc-1", "ancien123", "nouveau123"));
        verify(identity, never()).setPassword(any(), any());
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

    // ---------- mise à jour du profil ----------

    @Test
    void updateProfile_changesTheProfileAndSaves() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findById("u1")).thenReturn(Optional.of(user));
        UpdateProfileCommand command = new UpdateProfileCommand("Imen", "Hammami", "22333444",
                "ENIT", "http://photo", "nouvelle bio");

        User updated = service.updateProfile("u1", command);

        assertEquals("Imen", updated.getProfile().getFirstName());
        assertEquals("Hammami", updated.getProfile().getLastName());
        assertEquals("22333444", updated.getProfile().getPhone());
        assertEquals("ENIT", updated.getProfile().getUniversity());
        assertEquals("http://photo", updated.getProfile().getPhotoUrl());
        assertEquals("nouvelle bio", updated.getProfile().getBio());
        verify(users).save(user);
    }

    @Test
    void updateProfile_unknownUser_throwsUserNotFound() {
        when(users.findById("zzz")).thenReturn(Optional.empty());
        UpdateProfileCommand command = new UpdateProfileCommand("A", "B", null, "C", null, null);

        assertThrows(UserNotFoundException.class, () -> service.updateProfile("zzz", command));

        verify(users, never()).save(any(User.class));
    }

    @Test
    void updateProfile_blockedUser_throwsUserBlockedAndSavesNothing() {
        User user = userWithStatus(UserStatus.BLOCKED);
        when(users.findById("u1")).thenReturn(Optional.of(user));
        UpdateProfileCommand command = new UpdateProfileCommand("Sami", "Ben Ali", null,
                "ESPRIT", null, "tentative");

        assertThrows(UserBlockedException.class, () -> service.updateProfile("u1", command));

        assertEquals("Nour", user.getProfile().getFirstName());
        verify(users, never()).save(any(User.class));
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

    // ---------- rôle aligné sur le JWT ----------

    @Test
    void syncRole_adminInToken_updatesStoredRole() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findByKeycloakId("kc-1")).thenReturn(Optional.of(user));

        User synced = service.syncRole("kc-1", Role.ADMIN);

        assertEquals(Role.ADMIN, synced.getRole());
        verify(users).save(user);
    }

    @Test
    void syncRole_sameRole_savesNothing() {
        User user = userWithStatus(UserStatus.ACTIVE);
        when(users.findByKeycloakId("kc-1")).thenReturn(Optional.of(user));

        assertSame(user, service.syncRole("kc-1", Role.USER));
        verify(users, never()).save(any(User.class));
    }
}
