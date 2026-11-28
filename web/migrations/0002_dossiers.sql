PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS member (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  director INTEGER NOT NULL DEFAULT 0, deputy INTEGER NOT NULL DEFAULT 0, pastoral INTEGER NOT NULL DEFAULT 0,
  birth_day INTEGER, birth_month INTEGER, show_birthday INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK(id = 1), delegate INTEGER NOT NULL DEFAULT 0,
  marriage_intake INTEGER REFERENCES member(id), child_intake INTEGER REFERENCES member(id)
);
INSERT OR IGNORE INTO settings(id) VALUES(1);
CREATE TABLE IF NOT EXISTS assignment (
  member_id INTEGER NOT NULL REFERENCES member(id), pole TEXT NOT NULL, role TEXT NOT NULL,
  PRIMARY KEY(member_id, pole)
);
CREATE TABLE IF NOT EXISTS ceremony (
  id TEXT PRIMARY KEY, day TEXT NOT NULL, place TEXT NOT NULL, open INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES member(id)
);
CREATE TABLE IF NOT EXISTS dossier (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, stage INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0,
  ref INTEGER NOT NULL REFERENCES member(id), coach TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL, due TEXT,
  answers TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', decision TEXT NOT NULL DEFAULT 'waiting',
  decision_date TEXT, blessing_day TEXT, blessing_time TEXT, blessing_place TEXT, date_confirmed_on TEXT,
  event_id TEXT REFERENCES ceremony(id), family_id TEXT, birth TEXT,
  participation TEXT NOT NULL DEFAULT 'waiting', photo TEXT NOT NULL DEFAULT 'none',
  certificate TEXT NOT NULL DEFAULT 'draft', presence TEXT NOT NULL DEFAULT 'unmarked',
  known TEXT NOT NULL DEFAULT 'unknown', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS follower (
  dossier_id TEXT NOT NULL REFERENCES dossier(id), member_id INTEGER NOT NULL REFERENCES member(id),
  PRIMARY KEY(dossier_id, member_id)
);
CREATE TABLE IF NOT EXISTS checklist (
  dossier_id TEXT NOT NULL REFERENCES dossier(id), item TEXT NOT NULL,
  member_id INTEGER NOT NULL REFERENCES member(id), checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(dossier_id, item)
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, dossier_id TEXT NOT NULL REFERENCES dossier(id),
  actor INTEGER REFERENCES member(id), label TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS dossier_ref ON dossier(ref);
CREATE INDEX IF NOT EXISTS dossier_event ON dossier(event_id);
CREATE TABLE IF NOT EXISTS ceremony_team (
  dossier_id TEXT PRIMARY KEY REFERENCES dossier(id),
  moderator TEXT NOT NULL,
  preacher TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_rate (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
