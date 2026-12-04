ALTER TABLE marriage_training_step ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE marriage_training_step SET position=rowid;
CREATE INDEX training_step_order ON marriage_training_step(formation,section,position);

CREATE TRIGGER append_training_step AFTER INSERT ON marriage_training_step BEGIN
  UPDATE marriage_training_step SET position=(
    SELECT COALESCE(MAX(position),0)+1 FROM marriage_training_step
    WHERE formation=NEW.formation AND section=NEW.section AND task<>NEW.task
  ) WHERE formation=NEW.formation AND task=NEW.task;
END;
