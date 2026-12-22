package com.campusride.meeting.presentation.dto;

import com.campusride.meeting.domain.model.Attachment;

public record AttachmentResponse(String id, String contentType, long size) {

    public static AttachmentResponse from(Attachment a) {
        return new AttachmentResponse(a.getId(), a.getContentType(), a.getSize());
    }
}
