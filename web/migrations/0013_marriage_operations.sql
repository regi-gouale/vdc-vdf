CREATE TABLE marriage_session_check(
 session TEXT NOT NULL, day TEXT NOT NULL, task TEXT NOT NULL, member_id INTEGER NOT NULL REFERENCES member(id),
 PRIMARY KEY(session,day,task)
);
ALTER TABLE dossier ADD COLUMN marriage_organisation TEXT NOT NULL DEFAULT '{}';
-- Enrich the standard milestones without replacing customised instructions.
UPDATE marriage_flow SET nodes=(SELECT json_group_array(json(CASE
  WHEN n.value->>'$.id'=CASE WHEN kind='fiances' THEN 'etape-3' ELSE 'etape-1' END
    AND coalesce(n.value->>'$.detail','') IN ('','Déroulement des sessions et accompagnement')
    THEN json_set(n.value,'$.detail','Déroulement des sessions + Accompagnement + Couple coach attribué + Bilan de participation + Avis du coach recueilli')
  WHEN n.value->>'$.id'='etape-4' AND coalesce(n.value->>'$.detail','')=''
    THEN json_set(n.value,'$.detail','Bilan transmis aux pasteurs + Décision pastorale consignée + Couple informé par le référent')
  ELSE n.value END)) FROM json_each(nodes) n),revision=revision+1;
