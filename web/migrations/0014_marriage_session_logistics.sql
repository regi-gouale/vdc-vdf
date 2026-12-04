CREATE TABLE marriage_session_logistics(
 session TEXT NOT NULL, day TEXT NOT NULL, confirmed INTEGER NOT NULL CHECK(confirmed>=0),
 budget TEXT NOT NULL, caterer TEXT NOT NULL, team TEXT NOT NULL, venue TEXT NOT NULL,
 revision INTEGER NOT NULL, PRIMARY KEY(session,day)
);
