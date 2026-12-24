package tn.esprit.booking_service.client;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Par defaut (developpement, tests) : un seul passager, toujours actif. */
@Component
@ConditionalOnProperty(name = "fake.users.enabled", havingValue = "true", matchIfMissing = true)
public class FakeUserClient implements UserClient {
    @Override
    public CurrentUser currentUser() {
        return new CurrentUser("dev-user", "ACTIVE");
    }
}