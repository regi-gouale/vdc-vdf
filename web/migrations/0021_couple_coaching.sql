ALTER TABLE couple_directory ADD COLUMN coach TEXT NOT NULL DEFAULT '';
CREATE TABLE couple_coach_feedback (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couple_directory(id),
  coach TEXT NOT NULL,
  day TEXT NOT NULL,
  body TEXT NOT NULL,
  next_action TEXT NOT NULL,
  author TEXT NOT NULL
);
CREATE INDEX couple_feedback_history ON couple_coach_feedback(couple_id,day DESC);
