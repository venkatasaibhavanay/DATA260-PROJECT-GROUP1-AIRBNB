-- Apply after 02_users.sql. Pause host signups while upgrading an existing database.
-- Preserve existing host identities and never lower an already higher counter.
SET @staynest_previous_stats_expiry = @@SESSION.information_schema_stats_expiry;
SET SESSION information_schema_stats_expiry = 0;
SET @staynest_host_id_floor_sql = (
    SELECT IF(AUTO_INCREMENT < 10001,
              'ALTER TABLE hosts AUTO_INCREMENT = 10001',
              'DO 0')
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hosts'
);
PREPARE staynest_host_id_floor FROM @staynest_host_id_floor_sql;
EXECUTE staynest_host_id_floor;
DEALLOCATE PREPARE staynest_host_id_floor;
SET SESSION information_schema_stats_expiry = @staynest_previous_stats_expiry;
