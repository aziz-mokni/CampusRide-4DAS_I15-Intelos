package com.campusride.meeting.infrastructure.persistence;

import com.campusride.meeting.domain.model.Conversation;
import com.campusride.meeting.domain.model.Message;
import com.campusride.meeting.domain.model.MessageType;
import com.campusride.meeting.domain.port.ConversationRepository;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class ConversationRepositoryAdapter implements ConversationRepository {

    private final SpringDataConversationRepository repo;
    private final MongoTemplate mongo;

    /** Les conversations creees avant le numero de version en recoivent un, sinon elles seraient vues comme nouvelles. */
    @PostConstruct
    void addMissingVersions() {
        mongo.updateMulti(Query.query(Criteria.where("version").exists(false)), Update.update("version", 0L), ConversationDocument.class);
    }

    @Override
    public Optional<Conversation> findById(String id) {
        return repo.findById(id).map(this::toDomain);
    }

    @Override
    public List<Conversation> findByParticipantId(String userId) {
        return repo.findByParticipant(userId).stream().map(this::toDomain).toList();
    }

    @Override
    public Conversation save(Conversation c) {
        ConversationDocument saved = repo.save(toDocument(c));
        return toDomain(saved);
    }

    private ConversationDocument toDocument(Conversation c) {
        List<MessageDocument> messages = c.getMessages().stream()
                .map(m -> MessageDocument.builder()
                        .id(m.getId()).senderId(m.getSenderId())
                        .type((m.getType() == null ? MessageType.TEXT : m.getType()).name())
                        .text(m.getText()).attachmentId(m.getAttachmentId())
                        .latitude(m.getLatitude()).longitude(m.getLongitude())
                        .sentAt(m.getSentAt()).editedAt(m.getEditedAt()).deleted(m.isDeleted())
                        .readBy(m.getReadBy() == null ? new ArrayList<>() : new ArrayList<>(m.getReadBy()))
                        .build())
                .toList();
        return ConversationDocument.builder()
                .id(c.getId()).tripId(c.getTripId())
                .participantIds(new ArrayList<>(c.getParticipantIds()))
                .messages(new ArrayList<>(messages))
                .clearedAt(c.getClearedAt() == null ? new HashMap<>() : new HashMap<>(c.getClearedAt()))
                .createdAt(c.getCreatedAt()).version(c.getVersion())
                .build();
    }

    private Conversation toDomain(ConversationDocument d) {
        List<Message> messages = d.getMessages().stream()
                .map(m -> Message.builder()
                        .id(m.getId()).senderId(m.getSenderId())
                        .type(m.getType() == null ? MessageType.TEXT : MessageType.valueOf(m.getType()))
                        .text(m.getText()).attachmentId(m.getAttachmentId())
                        .latitude(m.getLatitude()).longitude(m.getLongitude())
                        .sentAt(m.getSentAt()).editedAt(m.getEditedAt()).deleted(m.isDeleted())
                        .readBy(m.getReadBy() == null ? new ArrayList<>() : new ArrayList<>(m.getReadBy()))
                        .build())
                .toList();
        return Conversation.builder()
                .id(d.getId()).tripId(d.getTripId())
                .participantIds(new ArrayList<>(d.getParticipantIds()))
                .messages(new ArrayList<>(messages))
                .clearedAt(d.getClearedAt() == null ? new HashMap<>() : new HashMap<>(d.getClearedAt()))
                .createdAt(d.getCreatedAt()).version(d.getVersion())
                .build();
    }
}
