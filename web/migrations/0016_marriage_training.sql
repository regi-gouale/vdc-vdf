CREATE TABLE marriage_training(name TEXT PRIMARY KEY,opens TEXT,audience TEXT NOT NULL DEFAULT 'both' CHECK(audience IN ('both','fiances','regularisation')));
INSERT INTO marriage_training(name) SELECT formation FROM marriage_planned_session UNION SELECT session FROM marriage_session_check WHERE day='' AND session NOT IN(SELECT id FROM marriage_planned_session);
ALTER TABLE dossier ADD COLUMN formation TEXT REFERENCES marriage_training(name);
CREATE INDEX dossier_formation ON dossier(formation);
CREATE TABLE marriage_training_task(formation TEXT NOT NULL REFERENCES marriage_training(name),task TEXT NOT NULL,PRIMARY KEY(formation,task));
INSERT OR IGNORE INTO marriage_training_task
SELECT coalesce(p.formation,c.session),c.task FROM marriage_session_check c LEFT JOIN marriage_planned_session p ON p.id=c.session
WHERE (p.id IS NOT NULL OR c.day='') AND (c.task LIKE 'preparer-%' OR c.task LIKE 'lancer-%' OR c.task LIKE 'budget-%');
