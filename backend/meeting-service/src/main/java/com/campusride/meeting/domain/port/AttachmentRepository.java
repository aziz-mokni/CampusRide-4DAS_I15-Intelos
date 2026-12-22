package com.campusride.meeting.domain.port;

import com.campusride.meeting.domain.model.Attachment;
import java.util.Optional;

public interface AttachmentRepository {
    Attachment save(Attachment attachment);
    Optional<Attachment> findById(String id);
}
