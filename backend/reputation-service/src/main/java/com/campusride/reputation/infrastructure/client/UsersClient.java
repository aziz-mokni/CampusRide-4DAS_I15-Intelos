package com.campusride.reputation.infrastructure.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

/** Users service, found by name in Eureka (lb://USERS) unless clients.users.url is set. */
@FeignClient(name = "USERS", url = "${clients.users.url:}")
public interface UsersClient {

    record Me(String id) {}

    /** Profile of the user behind the JWT (forwarded by FeignConfig). */
    @GetMapping("/api/v1/users/me")
    Me me();
}
