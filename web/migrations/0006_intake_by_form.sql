ALTER TABLE settings ADD COLUMN fiances_intake INTEGER REFERENCES member(id);
ALTER TABLE settings ADD COLUMN regularisation_intake INTEGER REFERENCES member(id);

UPDATE settings SET fiances_intake = marriage_intake, regularisation_intake = marriage_intake WHERE id = 1;
