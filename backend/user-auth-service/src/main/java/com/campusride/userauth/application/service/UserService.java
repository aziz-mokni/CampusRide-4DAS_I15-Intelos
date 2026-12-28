package com.campusride.userauth.application.service;

import com.campusride.userauth.application.port.in.*;
import com.campusride.userauth.application.port.out.*;
import com.campusride.userauth.domain.exception.*;
import com.campusride.userauth.domain.model.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class UserService implements ManageUserUseCase {

    private final UserRepositoryPort users;
    private final EventPublisherPort events;
    private final IdentityProviderPort identity;

    public UserService(UserRepositoryPort users, EventPublisherPort events, IdentityProviderPort identity) {
        this.users = users;
        this.events = events;
        this.identity = identity;
    }

    @Override
    public User create(CreateUserCommand c) {
        if (users.existsByEmail(c.email())) {
            throw new EmailAlreadyUsedException(c.email());
        }
        boolean newAccount = c.password() != null;
        String keycloakId = newAccount
                ? identity.createAccount(c.email(), c.password(), c.firstName(), c.lastName())
                : c.keycloakId();
        if (!newAccount && users.findByKeycloakId(keycloakId).isPresent()) {
            throw new KeycloakIdAlreadyUsedException(keycloakId);
        }
        Profile profile = new Profile(UUID.randomUUID().toString(), c.firstName(),
                c.lastName(), c.phone(), c.university(), c.photoUrl(), c.bio());
        User user = new User(UUID.randomUUID().toString(), keycloakId, c.email(),
                Role.USER, UserStatus.ACTIVE, Instant.now(), profile);
        User saved;
        try {
            saved = users.save(user);
        } catch (RuntimeException e) {
            if (newAccount) identity.deleteAccount(keycloakId);   // pas de compte Keycloak orphelin
            throw e;
        }
        events.publishUserRegistered(saved);
        return saved;
    }

    @Override
    public User getById(String id) {
        return users.findById(id).orElseThrow(() -> new UserNotFoundException(id));
    }

    @Override
    public User getByKeycloakId(String keycloakId) {
        return users.findByKeycloakId(keycloakId)
                .orElseThrow(() -> new UserNotFoundException(keycloakId));
    }

    @Override
    public User syncRole(String keycloakId, Role role) {
        User user = getByKeycloakId(keycloakId);
        return user.changeRole(role) ? users.save(user) : user;
    }

    @Override
    public List<User> list(int page, int size) {
        return users.findAll(page, size);
    }

    @Override
    public long count() {
        return users.count();
    }

    @Override
    public User updateProfile(String id, UpdateProfileCommand c) {
        User user = getById(id);
        if (!user.isActive()) {
            throw new UserBlockedException(id);
        }
        user.getProfile().update(c.firstName(), c.lastName(), c.phone(),
                c.university(), c.photoUrl(), c.bio());
        return users.save(user);
    }

    @Override
    public User changeStatus(String id, UserStatus status) {
        User user = getById(id);
        if (user.getStatus() == status) {
            return user;   // rien à changer : pas de nouvel événement user.blocked
        }
        if (status == UserStatus.BLOCKED) {
            user.block();
        } else {
            user.activate();
        }
        User saved = users.save(user);
        if (status == UserStatus.BLOCKED) {
            events.publishUserBlocked(saved);
        }
        return saved;
    }

    @Override
    public void delete(String id) {
        User user = getById(id);                 // 404 si inconnu
        identity.deleteAccount(user.getKeycloakId());
        users.deleteById(id);
    }

    @Override
    public void changePassword(String keycloakId, String currentPassword, String newPassword) {
        User user = getByKeycloakId(keycloakId);          // 404 si pas de profil
        if (!user.isActive()) {
            throw new UserBlockedException(user.getId());
        }
        if (!identity.checkPassword(user.getEmail(), currentPassword)) {
            throw new WrongPasswordException();
        }
        identity.setPassword(keycloakId, newPassword);
    }

    @Override
    public void deleteByAdmin(String id) {
        User user = getById(id);                 // 404 si inconnu
        identity.disableAccount(user.getKeycloakId());
        users.deleteById(id);
    }

    @Override
    public List<User> searchDrivers(String query, int limit) {
        String q = query == null ? "" : query.trim();
        if (q.length() < 2) {
            return List.of();
        }
        return users.searchDrivers(q, limit);
    }
}
