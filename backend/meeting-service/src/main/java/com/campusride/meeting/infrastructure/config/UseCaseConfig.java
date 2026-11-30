package com.campusride.meeting.infrastructure.config;

import com.campusride.meeting.application.usecase.*;
import com.campusride.meeting.domain.port.ConversationRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Les cas d'utilisation sont des classes Java pures : c'est ici qu'on les declare comme beans. */
@Configuration
public class UseCaseConfig {

    @Bean CreateConversationUseCase createConversationUseCase(ConversationRepository r) { return new CreateConversationUseCase(r); }
    @Bean ListConversationsUseCase listConversationsUseCase(ConversationRepository r) { return new ListConversationsUseCase(r); }
    @Bean GetMessagesUseCase getMessagesUseCase(ConversationRepository r) { return new GetMessagesUseCase(r); }
    @Bean SendMessageUseCase sendMessageUseCase(ConversationRepository r) { return new SendMessageUseCase(r); }
}
