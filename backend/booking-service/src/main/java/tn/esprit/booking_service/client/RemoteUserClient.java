package tn.esprit.booking_service.client;

import feign.FeignException;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tn.esprit.booking_service.exception.ForbiddenException;

/** Vrai client du service Utilisateurs (OpenFeign), actif quand FAKE_USERS_ENABLED=false. */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "fake.users.enabled", havingValue = "false")
public class RemoteUserClient implements UserClient {

    private final UsersApi users;
    private final RemoteCalls remote;

    @Override
    public CurrentUser currentUser() {
        try {
            CurrentUser me = remote.call("users", users::me);
            if (me != null && me.id() != null) {
                return me;
            }
        } catch (FeignException.NotFound e) {
            // compte Keycloak sans profil USERS : refuse ci-dessous
        }
        throw new ForbiddenException("Profil utilisateur requis");
    }
}
