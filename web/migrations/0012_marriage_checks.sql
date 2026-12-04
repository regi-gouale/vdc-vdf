CREATE TABLE marriage_check (
  dossier_id TEXT NOT NULL REFERENCES dossier(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  item TEXT NOT NULL,
  PRIMARY KEY(dossier_id,status,item)
);
