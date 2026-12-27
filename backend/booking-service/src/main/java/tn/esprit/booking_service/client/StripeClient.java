package tn.esprit.booking_service.client;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@Slf4j
@Component
public class StripeClient {

    private final RestClient rest = RestClient.create("https://api.stripe.com/v1");
    private final String key;

    public StripeClient(@Value("${STRIPE_SECRET_KEY:}") String key) {
        this.key = key;
        if (key.isBlank()) {
            log.warn("STRIPE_SECRET_KEY absente : le paiement par carte sera refusé (voir README)");
        }
    }

    public Map<?, ?> createSession(MultiValueMap<String, String> form) {
        return send(rest.post().uri("/checkout/sessions")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form));
    }

    public Map<?, ?> getSession(String sessionId) {
        return send(rest.get().uri("/checkout/sessions/{id}", sessionId));
    }

    /** Rembourse la totalité. La clé d'idempotence évite un double remboursement si l'annulation est rejouée. */
    public void refund(String paymentIntentId, String idempotencyKey) {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("payment_intent", paymentIntentId);
        send(rest.post().uri("/refunds")
                .header("Idempotency-Key", idempotencyKey)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form));
    }

    private Map<?, ?> send(RestClient.RequestHeadersSpec<?> request) {
        try {
            return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + key).retrieve().body(Map.class);
        } catch (RestClientException e) {
            log.warn("Stripe : {}", e.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Stripe est indisponible ou a refusé l'opération");
        }
    }
}
