-- Keep stable status IDs for existing dossiers. Split the default transitions
-- while retaining other destinations configured by the department.
WITH original AS (
  SELECT n.key AS position,n.value AS node,n.value->>'$.id' AS id
  FROM marriage_flow f,json_each(f.nodes) n WHERE f.kind='fiances'
), additions(anchor,position,id,label,detail,destination) AS (
  VALUES ('inscription',0.1,'prerequis','Prérequis','Fiançailles + accord des familles + entretien','etape-1'),
         ('etape-2',0.1,'integration','Intégration','Groupe WhatsApp + informations pratiques','rentree'),
         ('etape-2',0.2,'rentree','Réunion de rentrée','Vision + organisation + calendrier + coachs','etape-3')
), updated AS (
  SELECT position, CASE
    WHEN id='etape-1' AND node->>'$.label'='Accord initial & coach'
      THEN json_set(node,'$.label','Validation','$.detail','Accord pastoral + inscription + attribution coach')
    WHEN id='etape-3' AND node->>'$.label'='Formation EP1MR'
      THEN json_set(node,'$.label','Formation','$.detail','Déroulement des sessions et accompagnement')
    WHEN id IN ('inscription','etape-2') THEN json_set(node,
      '$.next',json((SELECT json_group_array(CASE WHEN original.id='inscription' AND e.value='etape-1' THEN 'prerequis'
        WHEN original.id='etape-2' AND e.value='etape-3' THEN 'integration' ELSE e.value END) FROM json_each(node,'$.next') e)),
      '$.label',CASE WHEN id='etape-2' AND node->>'$.label'='Présentation des fiancés' THEN 'Présentation à l’église' ELSE node->>'$.label' END)
    ELSE node END AS node,id FROM original
  UNION ALL
  SELECT o.position+a.position,json_object('id',a.id,'label',a.label,'detail',a.detail,'next',json_array(a.destination)),a.id
  FROM additions a JOIN original o ON o.id=a.anchor
), ordered AS (
  SELECT CASE WHEN id='etape-2' AND node->>'$.label'='Présentation à l’église'
    THEN json_set(node,'$.detail','Annonces + photos + prière') ELSE node END AS node FROM updated ORDER BY position
)
UPDATE marriage_flow SET nodes=(SELECT json_group_array(json(node)) FROM ordered),revision=revision+1
WHERE kind='fiances' AND (SELECT count(*) FROM original WHERE id IN ('inscription','etape-1','etape-2','etape-3'))=4
AND (SELECT count(*) FROM original)<=37
AND NOT EXISTS(SELECT 1 FROM original o JOIN additions a ON o.id=a.id OR lower(o.node->>'$.label')=lower(a.label))
AND NOT EXISTS(SELECT 1 FROM ordered GROUP BY lower(node->>'$.label') HAVING count(*)>1);
