package com.campusride.userauth.application.port.in;

import com.campusride.userauth.domain.model.Role;
import com.campusride.userauth.domain.model.User;
import com.campusride.userauth.domain.model.UserStatus;

import java.util.List;

public interface ManageUserUseCase {
    User create(CreateUserCommand command);
    User getById(String id);
    User getByKeycloakId(String keycloakId);
    /** Profil de l'utilisateur, avec le rôle aligné sur celui porté par son JWT. */
    User syncRole(String keycloakId, Role role);
    List<User> list(int page, int size);
    long count();
    User updateProfile(String id, UpdateProfileCommand command);
    User changeStatus(String id, UserStatus status);
    /** Suppression par l'utilisateur lui-même : le compte Keycloak est supprimé. */
    void delete(String id);
    /** Suppression par un administrateur : le compte Keycloak est désactivé, la connexion affiche « compte supprimé ». */
    void deleteByAdmin(String id);
    /** Vérifie le mot de passe actuel auprès de Keycloak, puis le remplace. */
    void changePassword(String keycloakId, String currentPassword, String newPassword);
    List<User> searchDrivers(String query, int limit);
}
