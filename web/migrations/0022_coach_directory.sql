CREATE TABLE directory_coach (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) > 0)
);

INSERT INTO directory_coach(name)
SELECT DISTINCT coach FROM couple_directory WHERE coach <> '';

CREATE INDEX couple_directory_by_coach ON couple_directory(coach);

CREATE TRIGGER directory_register_assigned_coach
AFTER UPDATE OF coach ON couple_directory WHEN NEW.coach <> ''
BEGIN
  INSERT INTO directory_coach(name) VALUES(NEW.coach) ON CONFLICT(name) DO NOTHING;
END;

CREATE TRIGGER directory_unassign_deleted_coach
AFTER DELETE ON directory_coach
BEGIN
  UPDATE couple_directory SET coach='', revision=revision+1 WHERE coach=OLD.name;
END;
