package com.campusride.notification.infrastructure.persistence;

import com.campusride.notification.domain.enums.Channel;
import com.campusride.notification.domain.enums.NotificationStatus;
import com.campusride.notification.domain.model.Notification;
import com.campusride.notification.domain.port.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class NotificationRepositoryAdapter implements NotificationRepository {

    private final SpringDataNotificationRepository repo;

    @Override
    public Notification save(Notification n) {
        return toDomain(repo.save(toEntity(n)));
    }

    @Override
    public Optional<Notification> findById(String id) {
        return repo.findById(id).map(this::toDomain);
    }

    @Override
    public List<Notification> findByUserIds(Collection<String> userIds, NotificationStatus status, Channel channel, int page, int size) {
        PageRequest pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        return repo.search(userIds, status, channel, pageable).stream().map(this::toDomain).toList();
    }

    @Override
    public void deleteById(String id) {
        repo.deleteById(id);
    }

    private NotificationEntity toEntity(Notification n) {
        return NotificationEntity.builder()
                .id(n.getId()).userId(n.getUserId()).type(n.getType())
                .channel(n.getChannel()).status(n.getStatus())
                .message(n.getMessage()).createdAt(n.getCreatedAt()).build();
    }

    private Notification toDomain(NotificationEntity e) {
        return Notification.builder()
                .id(e.getId()).userId(e.getUserId()).type(e.getType())
                .channel(e.getChannel()).status(e.getStatus())
                .message(e.getMessage()).createdAt(e.getCreatedAt()).build();
    }
}
