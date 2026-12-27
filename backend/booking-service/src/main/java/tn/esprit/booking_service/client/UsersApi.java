package tn.esprit.booking_service.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

/** Service Utilisateurs, trouve par son nom dans Eureka (lb://USERS) sauf si clients.users.url est renseigne. */
@FeignClient(name = "USERS", url = "${clients.users.url:}")
public interface UsersApi {

    @GetMapping("/api/v1/users/me")
    UserClient.CurrentUser me();
}
