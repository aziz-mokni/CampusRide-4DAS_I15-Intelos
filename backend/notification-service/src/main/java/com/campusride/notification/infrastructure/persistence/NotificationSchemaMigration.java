package com.campusride.notification.infrastructure.persistence;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;

/**
 * Une base H2 creee avant l'ajout de MESSAGE_RECEIVED peut avoir une colonne "type" limitee aux anciennes
 * valeurs (ddl-auto=update ne modifie pas une colonne existante). On la remplace par un simple VARCHAR.
 * Sans effet (et sans erreur bloquante) sur une base neuve.
 */
@Slf4j
@Component
@Order(0)
@RequiredArgsConstructor
public class NotificationSchemaMigration implements CommandLineRunner {

    private final DataSource dataSource;

    @Override
    public void run(String... args) {
        try (Connection c = dataSource.getConnection(); Statement st = c.createStatement()) {
            st.execute("ALTER TABLE notifications ALTER COLUMN type SET DATA TYPE VARCHAR(40)");
            log.info("notifications.type is now a plain VARCHAR(40)");
        } catch (Exception e) {
            log.warn("notifications.type migration skipped: {}", e.getMessage());
        }
    }
}
