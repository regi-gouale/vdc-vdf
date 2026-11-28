import type {D1PreparedStatement} from "@cloudflare/workers-types";
import type {Database} from "./d1.ts";
import {z} from "zod";
import type {DossierRow,Settings} from "../lib/types.ts";
import {dateFr} from "../lib/domain.ts";

export type Value = string | number | null;
export class HttpError extends Error {
  constructor(public status:number,message:string){super(message);}
}
export const forbidden = () => new HttpError(403,"Vous n’avez pas les droits pour cette action.");
export const missing = () => new HttpError(404,"Cette page ou ce dossier est introuvable.");
export const conflict = (message:string) => new HttpError(409,message);
export const invalid = (message:string) => new HttpError(400,message);
export const select = <T>(db:Database,sql:string,...args:Value[]) => db.prepare(sql).bind(...args).first<T>();
export const all = async <T>(db:Database,sql:string,...args:Value[]) => (await db.prepare(sql).bind(...args).all<T>()).results;
export const execute = (db:Database,sql:string,...args:Value[]) => db.prepare(sql).bind(...args);
export const settings = (db:Database) => select<Settings>(db,
  "SELECT delegate, fiances_intake, regularisation_intake, child_intake FROM settings WHERE id=1");
export const log = (db:Database,id:string,actor:number|null,label:string,guard=false) => execute(db,
  `INSERT INTO activity(dossier_id,actor,label) SELECT ?,?,? ${guard?"WHERE changes()=1":""}`,id,actor,label);
export async function change(db:Database,d:DossierRow & {revision:number},actor:number,label:string,values:Record<string,Value>,before:D1PreparedStatement[]=[]) {
  const fields=[...Object.keys(values).map(key=>key+"=?"),"revision=revision+1"];
  const result=await db.batch([
    ...before,
    execute(db,`UPDATE dossier SET ${fields.join(",")} WHERE id=? AND revision=?`,...Object.values(values),d.id,d.revision),
    log(db,d.id,actor,label,true),
  ]);
  if(!result[before.length].meta.changes) throw conflict("Le dossier a été modifié. Rechargez-le avant de réessayer.");
}
export async function jsonBody(req:Request,limit=65536) {
  if(!req.headers.get("content-type")?.startsWith("application/json") || !req.body) throw invalid("Le contenu du formulaire est invalide.");
  const reader=req.body.getReader();
  const decoder=new TextDecoder();
  let length=0,text="";
  for(;;){
    const part=await reader.read();
    if(part.done) break;
    length+=part.value.byteLength;
    if(length>limit){await reader.cancel();throw new HttpError(413,"Le formulaire est trop volumineux.");}
    text+=decoder.decode(part.value,{stream:true});
  }
  try { return z.record(z.string(),z.unknown()).parse(JSON.parse(text+decoder.decode())); }
  catch { throw invalid("Le contenu du formulaire est invalide."); }
}
export function formatConfirmation(day:string){return "Date confirmée par les pasteurs · "+dateFr(day);}
