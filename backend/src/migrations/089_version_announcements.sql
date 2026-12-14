-- Which app versions have already been announced to members by push. Version 16
-- is the baseline (everyone already has it), so nothing goes out until a newer
-- version code is set as the latest.
CREATE TABLE IF NOT EXISTS app_version_announcements (
  version_code INT NOT NULL PRIMARY KEY,
  announced_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
);

INSERT IGNORE INTO app_version_announcements (version_code) VALUES (16);
