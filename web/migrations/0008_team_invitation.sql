CREATE TABLE team_invitation (
  email TEXT PRIMARY KEY NOT NULL,
  id TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
);
