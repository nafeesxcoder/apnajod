-- The chat list looks up "every chat this member is in". The member is first or second in
-- "dm:<a>:<b>"; the second one had no index, so each list read the whole message table.
ALTER TABLE chat_messages
  ADD COLUMN participant_b VARCHAR(160) GENERATED ALWAYS AS (SUBSTRING_INDEX(conversation_id, ':', -1)) VIRTUAL,
  ADD INDEX idx_chatmsg_participant_b (participant_b, created_at_ms);
