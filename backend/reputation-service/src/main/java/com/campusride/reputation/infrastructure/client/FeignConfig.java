package com.campusride.reputation.infrastructure.client;

import com.campusride.reputation.trace.CallTraceFilter;
import feign.FeignException;
import feign.RequestInterceptor;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.slf4j.MDC;
import org.springframework.cloud.circuitbreaker.resilience4j.Resilience4JCircuitBreakerFactory;
import org.springframework.cloud.circuitbreaker.resilience4j.Resilience4JConfigBuilder;
import org.springframework.cloud.client.circuitbreaker.Customizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Duration;

@Configuration
public class FeignConfig {

    /** Forwards the caller's JWT and the trace id of the current request. */
    @Bean
    RequestInterceptor callerHeaders() {
        return template -> {
            String trace = MDC.get(CallTraceFilter.KEY);
            if (trace != null) template.header(CallTraceFilter.HEADER, trace);
            if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
                String token = attrs.getRequest().getHeader(HttpHeaders.AUTHORIZATION);
                if (token != null) template.header(HttpHeaders.AUTHORIZATION, token);
            }
        };
    }

    /** Opens after 50 % failures over 10 calls, retries after 15 s. A 4xx is an answer, not an outage: ignored. */
    @Bean
    Customizer<Resilience4JCircuitBreakerFactory> circuitBreakerDefaults() {
        return factory -> factory.configureDefault(id -> new Resilience4JConfigBuilder(id)
                .circuitBreakerConfig(CircuitBreakerConfig.custom()
                        .slidingWindowSize(10)
                        .failureRateThreshold(50)
                        .waitDurationInOpenState(Duration.ofSeconds(15))
                        .ignoreExceptions(FeignException.FeignClientException.class)
                        .build())
                .build());
    }
}
