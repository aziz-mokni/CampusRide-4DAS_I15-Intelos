package com.campusride.notification.infrastructure.client;

import feign.FeignException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Identifiants de l'utilisateur connecte.
 * Les notifications creees depuis les evenements RabbitMQ portent l'id interne USERS
 * (userId, passengerId...), alors que le JWT porte l'id Keycloak (sub) : on cherche avec les deux.
 */
@Slf4j
@Component
public class CurrentUserIds {

    private final UsersClient usersClient;

    public CurrentUserIds(UsersClient usersClient) {
        this.usersClient = usersClient;
    }

    public Set<String> of(Jwt jwt) {
        Set<String> ids = new LinkedHashSet<>();
        ids.add(jwt.getSubject());
        try {
            UserResponse me = usersClient.me();   // appel synchrone a USERS avec le JWT de l'utilisateur
            if (me != null && me.id() != null) {
                ids.add(me.id());
            }
        } catch (FeignException.NotFound e) {
            // pas de profil USERS (ex. compte admin cree seulement dans Keycloak) : id Keycloak seul
        } catch (RuntimeException e) {
            // USERS indisponible : on degrade en n'utilisant que l'id Keycloak
            log.warn("USERS unavailable, notifications limited to Keycloak id {}: {}", jwt.getSubject(), e.toString());
        }
        return ids;
    }
}
