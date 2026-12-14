-- A timed suspension ends by itself: this is when it lifts. Null means it stays until an
-- admin restores the account (as every suspension did before this).
ALTER TABLE users ADD COLUMN suspended_until DATETIME(6) NULL;
