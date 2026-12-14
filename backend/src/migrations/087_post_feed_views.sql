-- How often each member has been shown each post on Home, so the next visit or refresh
-- brings something new up instead of the same post at the top.
CREATE TABLE IF NOT EXISTS post_feed_views (
  viewer_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  seen_count INT NOT NULL DEFAULT 1,
  seen_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (viewer_id, post_id),
  INDEX idx_feed_view_post (post_id),
  CONSTRAINT fk_feed_view_viewer FOREIGN KEY (viewer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_feed_view_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
