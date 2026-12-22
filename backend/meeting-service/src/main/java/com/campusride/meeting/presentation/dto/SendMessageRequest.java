package com.campusride.meeting.presentation.dto;

import com.campusride.meeting.domain.model.MessageType;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;

/**
 * type absent = TEXT. TEXT : text obligatoire ; IMAGE : attachmentId (voir POST /attachments) ;
 * LOCATION : latitude et longitude.
 */
public record SendMessageRequest(
        MessageType type,
        @Size(max = 2000) String text,
        @Size(max = 100) String attachmentId,
        @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @DecimalMin("-180") @DecimalMax("180") Double longitude) {}
