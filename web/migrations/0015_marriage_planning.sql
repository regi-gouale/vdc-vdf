CREATE TABLE marriage_planned_session(
 id TEXT PRIMARY KEY, formation TEXT NOT NULL, title TEXT NOT NULL, day TEXT NOT NULL,
 UNIQUE(formation,day,title)
);
INSERT INTO marriage_planned_session
SELECT lower(hex(randomblob(16))),session,'Session de formation',day FROM (
 SELECT session,day FROM marriage_session_logistics UNION SELECT session,day FROM marriage_session_check WHERE day<>''
);
-- Copy legacy preparation into independent sessions, including formerly shared checks.
INSERT INTO marriage_session_check
SELECT p.id,p.day,c.task,c.member_id FROM marriage_planned_session p JOIN marriage_session_check c
 ON c.session=p.formation AND c.day IN ('',p.day);
INSERT INTO marriage_session_logistics
SELECT p.id,p.day,l.confirmed,l.budget,l.caterer,l.team,l.venue,l.revision
FROM marriage_planned_session p JOIN marriage_session_logistics l ON l.session=p.formation AND l.day=p.day;
ALTER TABLE marriage_planned_session ADD COLUMN notes TEXT NOT NULL DEFAULT '';
