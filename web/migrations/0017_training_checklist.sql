CREATE TABLE marriage_step_template(task TEXT PRIMARY KEY,section TEXT NOT NULL,label TEXT NOT NULL);
INSERT INTO marriage_step_template VALUES
('preparer-0','preparer','Faire valider les dates de session par les pasteurs.'),
('preparer-1','preparer','Préparer les annonces d’ouverture pour le culte.'),
('preparer-2','preparer','Ouvrir les inscriptions au comptoir, par formulaire, QR code ou e-mail. L’admin transmet les demandes au référent.'),
('preparer-3','preparer','Vérifier le nombre de couples inscrits et confirmer le lancement.'),
('lancer-0','lancer','Utiliser le groupe WhatsApp existant de la session sur la communauté VDC/VDF.'),
('lancer-1','lancer','Organiser la réunion Zoom avec le pasteur. Rappeler que la date du mariage attend la validation de la formation.'),
('lancer-2','lancer','Envoyer le formulaire de renseignements et demander les éléments de reconnaissance et d’accord des familles.'),
('budget-0','budget','Évaluer le budget et la contribution éventuelle des couples, puis les valider avec les pasteurs.'),
('budget-1','budget','Confirmer les dates définitives ou flexibles avec les pasteurs.'),
('budget-2','budget','Transmettre au référent le planning validé et diffuser les informations finales sur WhatsApp.');

CREATE TABLE marriage_training_step(
  formation TEXT NOT NULL REFERENCES marriage_training(name),
  task TEXT NOT NULL,
  section TEXT NOT NULL,
  label TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0 CHECK(checked IN (0,1)),
  PRIMARY KEY(formation,task)
);
INSERT INTO marriage_training_step
SELECT t.name,s.task,s.section,s.label,c.task IS NOT NULL
FROM marriage_training t CROSS JOIN marriage_step_template s
LEFT JOIN marriage_training_task c ON c.formation=t.name AND c.task=s.task
ORDER BY s.rowid;

CREATE TRIGGER populate_training_steps AFTER INSERT ON marriage_training BEGIN
  INSERT INTO marriage_training_step(formation,task,section,label)
  SELECT NEW.name,task,section,label FROM marriage_step_template ORDER BY rowid;
END;
