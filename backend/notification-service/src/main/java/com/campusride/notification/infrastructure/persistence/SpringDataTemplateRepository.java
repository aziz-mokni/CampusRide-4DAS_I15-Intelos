package com.campusride.notification.infrastructure.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SpringDataTemplateRepository extends JpaRepository<TemplateEntity, String> {}
