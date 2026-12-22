package com.campusride.meeting.infrastructure.persistence;

import org.springframework.data.mongodb.repository.MongoRepository;

public interface SpringDataAttachmentRepository extends MongoRepository<AttachmentDocument, String> {}
