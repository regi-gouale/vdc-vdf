CREATE TABLE marriage_section_template (id TEXT PRIMARY KEY,title TEXT NOT NULL,owner TEXT NOT NULL,position INTEGER NOT NULL);
INSERT INTO marriage_section_template VALUES
('preparer','Préparer la formation','Responsable ou adjoint · Référent mariage · Admin',1),
('lancer','Lancer la formation','Responsable ou adjoint · Référent mariage',2),
('budget','Planning et budget','Équipe mariage · Responsable ou adjoint',3);

CREATE TABLE marriage_training_section (
  formation TEXT NOT NULL REFERENCES marriage_training(name),id TEXT NOT NULL,
  title TEXT NOT NULL,owner TEXT NOT NULL DEFAULT '',position INTEGER NOT NULL,
  PRIMARY KEY(formation,id)
);
INSERT INTO marriage_training_section SELECT t.name,s.* FROM marriage_training t CROSS JOIN marriage_section_template s;
CREATE TRIGGER populate_training_sections AFTER INSERT ON marriage_training BEGIN
  INSERT INTO marriage_training_section SELECT NEW.name,s.* FROM marriage_section_template s;
END;
CREATE TRIGGER remove_section_steps AFTER DELETE ON marriage_training_section BEGIN
  DELETE FROM marriage_training_step WHERE formation=OLD.formation AND section=OLD.id;
END;
