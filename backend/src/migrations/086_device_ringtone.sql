-- The call ringtone each phone chose, so a call that comes in while the app is closed
-- rings with it. Null means the default call sound.
ALTER TABLE device_push_tokens ADD COLUMN call_ringtone VARCHAR(20) NULL;
