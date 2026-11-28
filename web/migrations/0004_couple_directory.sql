CREATE TABLE couple_directory (
  id TEXT PRIMARY KEY,
  identity_key TEXT NOT NULL UNIQUE,
  search_key TEXT NOT NULL,
  family_name TEXT NOT NULL,
  husband TEXT NOT NULL,
  wife TEXT NOT NULL,
  children TEXT NOT NULL,
  marriage_day TEXT,
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX couple_directory_order ON couple_directory(search_key,id);
