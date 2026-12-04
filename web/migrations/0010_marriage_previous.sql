ALTER TABLE dossier ADD COLUMN marriage_previous TEXT;
-- Historical entries record the destination label, so the penultimate entry
-- identifies the previous step even if the workflow has since been edited.
UPDATE dossier SET marriage_previous=(
  SELECT substr(label,length('Statut · ')+1) FROM activity
  WHERE dossier_id=dossier.id AND label LIKE 'Statut · %'
  ORDER BY id DESC LIMIT 1 OFFSET 1
) WHERE kind IN ('fiances','regularisation');
