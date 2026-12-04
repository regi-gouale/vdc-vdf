CREATE TABLE couple_address (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  dossier_id TEXT NOT NULL UNIQUE REFERENCES dossier(id) ON DELETE CASCADE,
  original_title TEXT NOT NULL
);
INSERT INTO couple_address(dossier_id,original_title)
SELECT id,title FROM dossier WHERE kind IN ('fiances','regularisation') ORDER BY created_at,id;
CREATE TRIGGER allocate_couple_address AFTER INSERT ON dossier
WHEN NEW.kind IN ('fiances','regularisation')
BEGIN
  INSERT INTO couple_address(dossier_id,original_title) VALUES(NEW.id,NEW.title);
END;
