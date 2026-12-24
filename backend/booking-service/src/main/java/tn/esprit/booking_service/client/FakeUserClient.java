package tn.esprit.booking_service.client;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Par defaut (developpement, tests) : tout passager est considere actif. */
@Component
@ConditionalOnProperty(name = "fake.users.enabled", havingValue = "true", matchIfMissing = true)
public class FakeUserClient implements UserClient {
    @Override
    public String currentUserStatus() {
        return "ACTIVE";
    }
}