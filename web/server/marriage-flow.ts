import {z} from "zod";
import {flowSchema,marriageItems} from "../lib/marriage-flow.ts";
import type {Member} from "../lib/types.ts";
import type {Database} from "./d1.ts";
import {conflict,execute,forbidden,log,missing,select} from "./lib.ts";
export async function marriageFlow(db:Database,member:Member,parts:string[],body:Record<string,unknown>|null){
  if(parts[1]==="dossier"){
    if(body?.action==="attach-training"){
      const {formation,revision}=z.object({formation:z.string().min(1).max(80),revision:z.number().int()}).parse(body);
      const [result]=await db.batch([
        execute(db,`UPDATE dossier SET formation=?,revision=revision+1
          WHERE id=? AND revision=? AND formation IS NULL AND kind IN ('fiances','regularisation')
          AND (? OR ref=?) AND EXISTS(SELECT 1 FROM marriage_training WHERE name=? AND audience IN ('both',dossier.kind))`,
          formation,parts[2],revision,member.director,member.id,formation),
        execute(db,"INSERT INTO activity(dossier_id,actor,label) SELECT ?,?,? WHERE changes()=1",
          parts[2],member.id,"Rattachement à la formation · "+formation)
      ]);
      if(!result.meta.changes)throw conflict("Rattachement impossible. Rechargez le suivi pour vérifier le dossier et la formation.");
      return {ok:true};
    }
    if(body && "checked" in body){
      const {status,item,revision,checked}=z.object({status:z.string(),item:z.string().min(1).max(400),revision:z.number().int(),checked:z.boolean()}).parse(body);
      const flow=await select<{detail:string|null;revision:number}>(db,`SELECT n.value->>'$.detail' detail,f.revision FROM dossier d
        JOIN marriage_flow f ON f.kind=d.kind,json_each(f.nodes) n WHERE d.id=? AND d.marriage_status=? AND n.value->>'$.id'=? AND (? OR d.ref=?)`,
        parts[2],status,status,member.director,member.id);
      if(!flow||!marriageItems(flow.detail??"").includes(item))throw conflict("Sous-étape indisponible. Actualisez le dossier.");
      const result=await db.batch([
        execute(db,`UPDATE dossier SET revision=revision+1 WHERE id=? AND revision=? AND marriage_status=? AND (? OR ref=?)
          AND EXISTS(SELECT 1 FROM marriage_flow WHERE kind=dossier.kind AND revision=?)`,parts[2],revision,status,member.director,member.id,flow.revision),
        execute(db,checked?"INSERT OR IGNORE INTO marriage_check SELECT ?,?,? WHERE changes()=1":
          "DELETE FROM marriage_check WHERE dossier_id=? AND status=? AND item=? AND changes()=1",parts[2],status,item)
      ]);
      if(!result[0].meta.changes)throw conflict("Le dossier a changé. Actualisez-le avant de réessayer.");
      return {ok:true};
    }
    const {status,revision}=z.object({status:z.string(),revision:z.number().int()}).parse(body);
    const from=await select<{detail:string|null;revision:number}>(db,`SELECT n.value->>'$.detail' detail,f.revision FROM dossier d
      JOIN marriage_flow f ON f.kind=d.kind,json_each(f.nodes) n WHERE d.id=? AND d.revision=? AND n.value->>'$.id'=d.marriage_status
      AND (? OR d.ref=?)`,parts[2],revision,member.director,member.id);
    if(!from)throw conflict("Transition indisponible. Actualisez le dossier.");
    const required=marriageItems(from.detail??"");
    const result=await db.batch([
      execute(db,`UPDATE dossier SET marriage_previous=(SELECT n.value->>'$.label'
        FROM marriage_flow f,json_each(f.nodes) n WHERE f.kind=dossier.kind AND n.value->>'$.id'=dossier.marriage_status),
        stage=CASE WHEN ?='etape-4' AND stage<4 THEN 4 ELSE stage END,
        marriage_status=?,revision=revision+1 WHERE id=? AND revision=? AND (? OR ref=?)
        AND (?<>'etape-5' OR decision='approved') AND (?<>'etape-6' OR stage=6)
        AND EXISTS(SELECT 1 FROM marriage_flow f,json_each(f.nodes) n,json_each(n.value,'$.next') t
        WHERE f.kind=dossier.kind AND n.value->>'$.id'=dossier.marriage_status AND t.value=? AND f.revision=?)
        AND NOT EXISTS(SELECT 1 FROM json_each(?) required WHERE NOT EXISTS(SELECT 1 FROM marriage_check c
          WHERE c.dossier_id=dossier.id AND c.status=dossier.marriage_status AND c.item=required.value))`,
        status,status,parts[2],revision,member.director,member.id,status,status,status,from.revision,JSON.stringify(required)),
      execute(db,`INSERT INTO activity(dossier_id,actor,label) SELECT d.id,?, 'Statut · ' || (n.value->>'$.label')
        FROM dossier d JOIN marriage_flow f ON f.kind=d.kind,json_each(f.nodes) n
        WHERE changes()=1 AND d.id=? AND n.value->>'$.id'=d.marriage_status`,member.id,parts[2])
    ]);
    if(!result[0].meta.changes)throw conflict("Transition indisponible. Actualisez le dossier.");
    return {ok:true};
  }
  const kind=parts[1];
  if(!body){
    const row=await select<{nodes:string;revision:number}>(db,"SELECT * FROM marriage_flow WHERE kind=?",kind);
    if(!row)throw missing();
    return {revision:row.revision,nodes:JSON.parse(row.nodes)};
  }
  if(!member.director)throw forbidden();
  const {revision,nodes}=z.object({revision:z.number().int(),nodes:flowSchema}).parse(body);
  const json=JSON.stringify(nodes);
  const result=await execute(db,`UPDATE marriage_flow SET nodes=?,revision=revision+1 WHERE kind=? AND revision=?
    AND NOT EXISTS(SELECT 1 FROM dossier d WHERE d.kind=? AND NOT EXISTS(
    SELECT 1 FROM json_each(?) n WHERE n.value->>'$.id'=d.marriage_status))`,json,kind,revision,kind,json).run();
  if(!result.meta.changes)throw conflict("Un statut supprimé est utilisé ou le parcours a été modifié.");
  return {ok:true};
}
