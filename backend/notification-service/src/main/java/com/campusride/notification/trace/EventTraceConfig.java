package com.campusride.notification.trace;

import org.aopalliance.intercept.MethodInterceptor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessagePostProcessor;
import org.springframework.amqp.rabbit.config.ContainerCustomizer;
import org.springframework.amqp.core.Correlation;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.rabbit.listener.SimpleMessageListenerContainer;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Trace les evenements ASYNCHRONES (RabbitMQ), sans toucher aux publishers ni aux listeners :
 * [ASYNC] [trace] publie / recu / traite. L'identifiant voyage dans l'en-tete X-Trace-Id du message.
 * Copie identique dans chaque service. Voir documentation/sync-async.md.
 */
@Configuration(proxyBeanMethods = false)
public class EventTraceConfig {

    private static final Logger log = LoggerFactory.getLogger(EventTraceConfig.class);

    @Bean
    static BeanPostProcessor traceEventsPublished() {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessAfterInitialization(Object bean, String name) {
                if (bean instanceof RabbitTemplate template) {
                    template.addBeforePublishPostProcessors(new PublishTrace());
                }
                return bean;
            }
        };
    }

    // ponytail: remplace l'advice chain du conteneur ; a combiner si spring.rabbitmq.listener.*.retry est active un jour.
    @Bean
    ContainerCustomizer<SimpleMessageListenerContainer> traceEventsConsumed() {
        return container -> container.setAdviceChain((MethodInterceptor) call -> {
            if (!(call.getArguments()[1] instanceof Message message)) {
                return call.proceed();
            }
            Object header = message.getMessageProperties().getHeader(CallTraceFilter.HEADER);
            String id = header == null ? "-" : header.toString();
            String type = message.getMessageProperties().getReceivedRoutingKey();
            String queue = message.getMessageProperties().getConsumerQueue();
            MDC.put(CallTraceFilter.KEY, id);
            log.info("[ASYNC] [{}] recu {} <- {}", id, type, queue);
            long start = System.nanoTime();
            boolean done = false;
            try {
                Object result = call.proceed();
                done = true;
                return result;
            } finally {
                log.info("[ASYNC] [{}] {} {} ({} ms)", id, done ? "traite" : "ECHEC", type,
                        (System.nanoTime() - start) / 1_000_000);
                MDC.remove(CallTraceFilter.KEY);
            }
        });
    }

    private static class PublishTrace implements MessagePostProcessor {
        @Override
        public Message postProcessMessage(Message message) {
            return message;
        }

        @Override
        public Message postProcessMessage(Message message, Correlation correlation, String exchange, String routingKey) {
            String id = MDC.get(CallTraceFilter.KEY);
            if (id != null) {
                message.getMessageProperties().setHeader(CallTraceFilter.HEADER, id);
            }
            log.info("[ASYNC] [{}] publie {} -> {}", id == null ? "-" : id, routingKey, exchange);
            return message;
        }
    }
}
