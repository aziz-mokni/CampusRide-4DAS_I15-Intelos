package com.campusride.meeting.presentation.dto;

import jakarta.validation.constraints.NotEmpty;
import java.util.List;

/**
 * Le createur (utilisateur connecte) est ajoute automatiquement aux participants.
 * tripId est optionnel : absent = conversation directe (sans trajet).
 */
public record CreateConversationRequest(
        String tripId,
        @NotEmpty List<String> participantIds) {}
