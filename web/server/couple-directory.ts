import type {Database} from "./d1.ts";
import {isoDay,today} from "../lib/domain.ts";
import {z} from "zod";
import {coupleSchemaToday,directoryPageSize,foldName,maxImportRows,type CoupleInput,type DirectoryCouple,type ImportResult} from "../lib/couple-directory.ts";
import {conflict,execute,missing,select} from "./lib.ts";

type DbCouple=Omit<DirectoryCouple,"children">&{children:string};
const revisionSchema=z.number().int().nonnegative();
const querySchema=z.object({q:z.string().trim().max(100),page:z.coerce.number().int().min(1).max(100_000)});

function columns(couple:CoupleInput){
  const names=[couple.familyName,couple.husband,couple.wife].map(foldName);
  return [
    JSON.stringify(names),[...names,...couple.children.map(foldName)].join(" "),
    couple.familyName,couple.husband,couple.wife,JSON.stringify(couple.children),couple.marriageDay,
  ] as const;
}

export async function directoryList(db:Database,params:URLSearchParams,coaching=false){
  const {q,page}=querySchema.parse({q:params.get("q")??"",page:params.get("page")??"1"});
  if(coaching && params.get("vue")==="coachs"){
    const where=q?" WHERE instr(lower(coach),lower(?))>0":"";
    const matching=q?[q]:[];
    const groups=`SELECT * FROM (
      SELECT c.id,c.name AS coach,count(d.id) AS total FROM directory_coach c
      LEFT JOIN couple_directory d ON d.coach=c.name GROUP BY c.id
      UNION ALL SELECT NULL,'',count(*) FROM couple_directory WHERE coach='' HAVING count(*)>0
    )${where}`;
    const [count,rows]=await db.batch([
      execute(db,`SELECT count(*) AS total FROM (${groups})`,...matching),
      execute(db,`${groups} ORDER BY coach='',coach COLLATE NOCASE,coach LIMIT ? OFFSET ?`,...matching,directoryPageSize,(page-1)*directoryPageSize),
    ]);
    return {total:(count.results[0] as {total:number}).total,groups:rows.results};
  }
  const coach=coaching?params.get("coach"):null;
  const searchWhere=q?" WHERE instr(search_key,?)>0":"";
  const where=searchWhere+(coach===null?"":(q?" AND":" WHERE")+" coach=?");
  const args=[...(q?[foldName(q)]:[]),...(coach===null?[]:[coach])];
  const [count,rows]=await db.batch([
    execute(db,`SELECT count(*) AS total FROM couple_directory${where}`,...args),
    execute(db,`SELECT id,family_name AS familyName,husband,wife,children,marriage_day AS marriageDay,revision
      ${coaching?`,coach,
        (SELECT day FROM couple_coach_feedback WHERE couple_id=couple_directory.id ORDER BY day DESC,rowid DESC LIMIT 1) AS lastDay,
        (SELECT next_action FROM couple_coach_feedback WHERE couple_id=couple_directory.id ORDER BY day DESC,rowid DESC LIMIT 1) AS nextAction`:""}
      FROM couple_directory${where} ORDER BY search_key,id LIMIT ? OFFSET ?`,...args,directoryPageSize,(page-1)*directoryPageSize),
  ]);
  return {total:(count.results[0] as {total:number}).total,
    couples:(rows.results as DbCouple[]).map(couple=>({...couple,children:JSON.parse(couple.children) as string[]}))};
}

export async function manageCoach(db:Database,input:unknown){
  const action=z.discriminatedUnion("action",[
    z.strictObject({action:z.literal("add"),name:z.string().trim().min(1).max(180)}),
    z.strictObject({action:z.literal("remove"),id:z.number().int().positive()}),
  ]).parse(input);
  if(action.action==="remove"){
    const deleted=await execute(db,"DELETE FROM directory_coach WHERE id=?",action.id).run();
    if(!deleted.meta.changes)throw missing();
  }else{
    const added=await execute(db,`INSERT INTO directory_coach(name) SELECT ?
      WHERE NOT EXISTS(SELECT 1 FROM directory_coach WHERE name=? COLLATE NOCASE)`,action.name,action.name).run();
    if(!added.meta.changes)throw conflict("Ce couple coach figure déjà dans le tableau.");
  }
  return {ok:true};
}

export async function createCouple(db:Database,input:unknown){
  const couple=coupleSchemaToday().parse(input);
  const result=await execute(db,`INSERT INTO couple_directory
      (id,identity_key,search_key,family_name,husband,wife,children,marriage_day)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(identity_key) DO NOTHING`,crypto.randomUUID(),...columns(couple)).run();
  if(!result.meta.changes) throw conflict("Un couple avec ce nom et ces prénoms figure déjà dans le répertoire.");
}

export async function editCouple(db:Database,id:string,input:unknown){
  const {revision,...couple}=coupleSchemaToday().extend({revision:revisionSchema}).parse(input);
  const result=await execute(db,`UPDATE OR IGNORE couple_directory SET
    identity_key=?,search_key=?,family_name=?,husband=?,wife=?,children=?,marriage_day=?,revision=revision+1
    WHERE id=? AND revision=?`,...columns(couple),id,revision).run();
  if(result.meta.changes)return;
  const current=await select<{revision:number}>(db,"SELECT revision FROM couple_directory WHERE id=?",id);
  if(!current) throw missing();
  if(current.revision!==revision) throw conflict("Cette fiche a été modifiée. Fermez-la et rechargez le répertoire avant de réessayer.");
  throw conflict("Un couple avec ce nom et ces prénoms figure déjà dans le répertoire.");
}

export async function importCouples(db:Database,input:unknown):Promise<ImportResult>{
  const importSchema=z.strictObject({
    rows:z.array(z.strictObject({line:z.number().int().min(2).max(maxImportRows+1),couple:coupleSchemaToday()})).min(1).max(maxImportRows),
  });
  const {rows}=importSchema.parse(input);
  const entries=rows.map(({line,couple})=>({line,id:crypto.randomUUID(),values:columns(couple)}));
  const statements=[];
  // One transaction for the import, with bounded JSON parameters for D1.
  for(let index=0;index<entries.length;index+=25){
    const values=entries.slice(index,index+25).map(({id,values})=>[id,...values]);
    statements.push(execute(db,`INSERT INTO couple_directory
      (id,identity_key,search_key,family_name,husband,wife,children,marriage_day)
      SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),
        json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),
        json_extract(value,'$[6]'),json_extract(value,'$[7]')
      FROM json_each(?) WHERE 1 ON CONFLICT(identity_key) DO NOTHING RETURNING id`,JSON.stringify(values)));
  }
  const results=await db.batch<{id:string}>(statements);
  const added=new Set(results.flatMap(result=>result.results.map(row=>row.id)));
  return {inserted:added.size,duplicateRows:entries.filter(entry=>!added.has(entry.id)).map(entry=>entry.line)};
}

export async function coachingRecord(db:Database,id:string,author:string,input?:unknown){
  if(input===undefined){
    const couple=await select<{coach:string;revision:number}>(db,"SELECT coach,revision FROM couple_directory WHERE id=?",id);
    if(!couple)throw missing();
    const history=await execute(db,`SELECT id,day,body,next_action,coach,author FROM couple_coach_feedback
      WHERE couple_id=? ORDER BY day DESC,rowid DESC`,id).all();
    const options=await execute(db,"SELECT id,name FROM directory_coach ORDER BY name COLLATE NOCASE").all<{id:number;name:string}>();
    return {...couple,history:history.results,coaches:options.results};
  }
  const action=z.discriminatedUnion("action",[
    z.strictObject({action:z.literal("assign"),coachId:z.number().int().positive().optional(),coach:z.string().trim().max(180),revision:revisionSchema}),
    z.strictObject({action:z.literal("feedback"),coach:z.string().trim().min(1).max(180),
      day:isoDay.refine(value=>value<=today(),"La date du retour doit être passée ou égale à aujourd’hui."),
      body:z.string().trim().min(1).max(4000),nextAction:z.string().trim().max(500)}),
  ]).parse(input);
  const statement=action.action==="assign"
    ?execute(db,`UPDATE couple_directory SET coach=?,revision=revision+1 WHERE id=? AND revision=?
      AND (? IS NULL OR EXISTS(SELECT 1 FROM directory_coach WHERE id=? AND name=?))`,action.coach,id,action.revision,action.coachId??null,action.coachId??null,action.coach)
    :execute(db,`INSERT INTO couple_coach_feedback(id,couple_id,coach,day,body,next_action,author)
      SELECT ?,id,coach,?,?,?,? FROM couple_directory WHERE id=? AND coach=?`,
      crypto.randomUUID(),action.day,action.body,action.nextAction,author,id,action.coach);
  if(!(await statement.run()).meta.changes)throw conflict("Le suivi a changé. Rouvrez la fiche pour la mettre à jour.");
  return {ok:true};
}
