package com.campusride.meeting.infrastructure.persistence;

import com.campusride.meeting.domain.model.Attachment;
import com.campusride.meeting.domain.port.AttachmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Optional;

@Component
@RequiredArgsConstructor
public class AttachmentRepositoryAdapter implements AttachmentRepository {

    private final SpringDataAttachmentRepository repo;

    @Override
    public Attachment save(Attachment a) {
        return toDomain(repo.save(AttachmentDocument.builder()
                .id(a.getId()).conversationId(a.getConversationId()).uploaderId(a.getUploaderId())
                .contentType(a.getContentType()).size(a.getSize()).data(a.getData())
                .createdAt(a.getCreatedAt()).build()));
    }

    @Override
    public Optional<Attachment> findById(String id) {
        return repo.findById(id).map(this::toDomain);
    }

    private Attachment toDomain(AttachmentDocument d) {
        return Attachment.builder()
                .id(d.getId()).conversationId(d.getConversationId()).uploaderId(d.getUploaderId())
                .contentType(d.getContentType()).size(d.getSize()).data(d.getData())
                .createdAt(d.getCreatedAt()).build();
    }
}
