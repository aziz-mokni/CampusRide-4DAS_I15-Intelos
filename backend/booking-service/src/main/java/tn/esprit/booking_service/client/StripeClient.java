package tn.esprit.booking_service.client;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Component
public class StripeClient {

    private final RestClient rest = RestClient.create("https://api.stripe.com/v1");
    private final String key;

    public StripeClient(@Value("${STRIPE_SECRET_KEY:}") String key) {
        this.key = key;
    }

    public Map<?, ?> createSession(MultiValueMap<String, String> form) {
        return rest.post().uri("/checkout/sessions")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve().body(Map.class);
    }

    public Map<?, ?> getSession(String sessionId) {
        return rest.get().uri("/checkout/sessions/{id}", sessionId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .retrieve().body(Map.class);
    }
}