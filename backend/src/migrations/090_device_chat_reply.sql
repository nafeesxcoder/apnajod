-- Phones whose app builds the chat notification itself (with a Reply box). Those
-- get chat pushes as data only; older apps keep getting a plain notification.
ALTER TABLE device_push_tokens ADD COLUMN chat_reply TINYINT(1) NOT NULL DEFAULT 0;
