package com.campusride.meeting.infrastructure.messaging;

import java.util.Map;

/** Enveloppe commune des evenements : { eventId, type, occurredAt, payload }. */
public record EventEnvelope(String eventId, String type, String occurredAt, Map<String, Object> payload) {}
