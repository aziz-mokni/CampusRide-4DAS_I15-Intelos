package com.campusride.meeting.infrastructure.config;

import com.campusride.meeting.application.usecase.*;
import com.campusride.meeting.domain.port.AttachmentRepository;
import com.campusride.meeting.domain.port.ConversationRepository;
import com.campusride.meeting.domain.port.MessageEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Les cas d'utilisation sont des classes Java pures : c'est ici qu'on les declare comme beans. */
@Configuration
public class UseCaseConfig {

    @Bean CreateConversationUseCase createConversationUseCase(ConversationRepository r) { return new CreateConversationUseCase(r); }
    @Bean ListConversationsUseCase listConversationsUseCase(ConversationRepository r) { return new ListConversationsUseCase(r); }
    @Bean GetMessagesUseCase getMessagesUseCase(ConversationRepository r, MessageEventPublisher e) { return new GetMessagesUseCase(r, e); }
    @Bean SendMessageUseCase sendMessageUseCase(ConversationRepository r, AttachmentRepository a, MessageEventPublisher e) { return new SendMessageUseCase(r, a, e); }
    @Bean EditMessageUseCase editMessageUseCase(ConversationRepository r) { return new EditMessageUseCase(r); }
    @Bean DeleteMessageUseCase deleteMessageUseCase(ConversationRepository r) { return new DeleteMessageUseCase(r); }
    @Bean DeleteConversationUseCase deleteConversationUseCase(ConversationRepository r) { return new DeleteConversationUseCase(r); }
    @Bean UploadAttachmentUseCase uploadAttachmentUseCase(ConversationRepository r, AttachmentRepository a) { return new UploadAttachmentUseCase(r, a); }
    @Bean GetAttachmentUseCase getAttachmentUseCase(ConversationRepository r, AttachmentRepository a) { return new GetAttachmentUseCase(r, a); }
}
