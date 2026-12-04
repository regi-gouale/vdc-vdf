CREATE TABLE registration_mail (
  dossier_id TEXT NOT NULL REFERENCES dossier(id) ON DELETE CASCADE,
  audience TEXT NOT NULL CHECK (audience IN ('applicant','referrer')),
  recipient TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  claim TEXT,
  failed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dossier_id,audience)
);

CREATE INDEX registration_mail_ready ON registration_mail(available_at) WHERE failed=0;
