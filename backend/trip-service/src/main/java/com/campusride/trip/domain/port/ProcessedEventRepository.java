package com.campusride.trip.domain.port;

public interface ProcessedEventRepository {
    boolean existsByEventId(String eventId);
    void markProcessed(String eventId);
}
