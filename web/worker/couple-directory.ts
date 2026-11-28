import type {D1Database} from "@cloudflare/workers-types";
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

export async function directoryList(db:D1Database,params:URLSearchParams){
  const {q,page}=querySchema.parse({q:params.get("q")??"",page:params.get("page")??"1"});
  const where=q?" WHERE instr(search_key,?)>0":"";
  const args=q?[foldName(q)]:[];
  const [count,rows]=await db.batch([
    execute(db,`SELECT count(*) AS total FROM couple_directory${where}`,...args),
    execute(db,`SELECT id,family_name AS familyName,husband,wife,children,marriage_day AS marriageDay,revision
      FROM couple_directory${where} ORDER BY search_key,id LIMIT ? OFFSET ?`,...args,directoryPageSize,(page-1)*directoryPageSize),
  ]);
  return {total:(count.results[0] as {total:number}).total,
    couples:(rows.results as DbCouple[]).map(couple=>({...couple,children:JSON.parse(couple.children) as string[]}))};
}

export async function createCouple(db:D1Database,input:unknown){
  const couple=coupleSchemaToday().parse(input);
  const result=await execute(db,`INSERT INTO couple_directory
      (id,identity_key,search_key,family_name,husband,wife,children,marriage_day)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(identity_key) DO NOTHING`,crypto.randomUUID(),...columns(couple)).run();
  if(!result.meta.changes) throw conflict("Un couple avec ce nom et ces prénoms figure déjà dans le répertoire.");
}

export async function editCouple(db:D1Database,id:string,input:unknown){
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

export async function importCouples(db:D1Database,input:unknown):Promise<ImportResult>{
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
