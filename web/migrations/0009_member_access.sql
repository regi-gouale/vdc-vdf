ALTER TABLE member ADD COLUMN removed_at TEXT;

CREATE TRIGGER reject_removed_member_session
BEFORE INSERT ON session
WHEN EXISTS (
  SELECT 1 FROM "user" u JOIN member m ON m.email = lower(u.email)
  WHERE u.id = NEW.userId AND m.removed_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'Member access revoked');
END;
