import {timingSafeEqual} from "node:crypto";
import type {D1Database,Fetcher} from "@cloudflare/workers-types";
import {ZodError} from "zod";
import type {Member} from "../lib/types.ts";
import {kindSchema} from "../lib/domain.ts";
import {authentication} from "./auth.ts";
import {apply,caseDetail,intake,listCases,updateCase} from "./cases.ts";
import {HttpError,forbidden,jsonBody,missing,select} from "./lib.ts";
import {readProfilePhoto,updateProfilePhoto} from "./profile-photo.ts";
import {createCouple,directoryList,editCouple,importCouples} from "./couple-directory.ts";
import {team,teamUpdate} from "./team.ts";

interface Env {
  DB:D1Database; ASSETS?:Fetcher;
  BETTER_AUTH_SECRET:string; BETTER_AUTH_URL:string; VDC_GATEWAY_SECRET?:string; VDC_RELEASE_SHA?:string;
}
function respond(payload:unknown,status=200){
  return Response.json(payload,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
function sameSecret(left:string,right:string){
  const a=new TextEncoder().encode(left),b=new TextEncoder().encode(right);
  return a.length===b.length&&timingSafeEqual(a,b);
}
async function publicLimit(req:Request,env:Env,gateway:boolean){
  // Use the platform IP (or the authenticated gateway's client IP), never a public forwarding header.
  const ip=req.headers.get(gateway?"x-vdc-client-ip":"cf-connecting-ip")||"unspecified";
  const now=Math.floor(Date.now()/1000);
  const bucket=Math.floor(now/3600);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.BETTER_AUTH_SECRET+"\0"+ip+"\0"+bucket));
  const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
  const result=await env.DB.batch([
    env.DB.prepare("DELETE FROM public_rate WHERE expires<?").bind(now),
    env.DB.prepare("INSERT INTO public_rate VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits").bind(key,(bucket+1)*3600),
  ]);
  if(Number((result[1].results[0] as {hits?:number}|undefined)?.hits)>40) throw new HttpError(429,"Trop de demandes. Réessayez plus tard.");
}

export default {
  async fetch(incoming:Request, env:Env) {
    try {
      const url=new URL(incoming.url);
      if(!env.BETTER_AUTH_SECRET||!env.BETTER_AUTH_URL||
        env.BETTER_AUTH_URL.startsWith("https://")&&!env.VDC_GATEWAY_SECRET)
        return respond({error:"Configuration du service incomplète."},503);
      const gateway=!!env.VDC_GATEWAY_SECRET;
      if(gateway&&!sameSecret(incoming.headers.get("x-vdc-gateway")||"",env.VDC_GATEWAY_SECRET!))
        return respond({error:"Cette route est indisponible."},404);
      if(url.pathname==="/api/health"){
        await env.DB.prepare("SELECT id FROM settings WHERE id=1").first();
        return respond({ready:true,release:env.VDC_RELEASE_SHA||"local"});
      }
      if(!url.pathname.startsWith("/api/")) return env.ASSETS?.fetch(incoming as never) ?? respond({error:"Introuvable."},404);
      const origin=env.BETTER_AUTH_URL;
      if(!origin||!env.BETTER_AUTH_SECRET) return respond({error:"Configuration du service incomplète."},503);
      const auth=authentication(env.DB,origin,env.BETTER_AUTH_SECRET,gateway);
      const req=gateway?new Request(new URL(url.pathname+url.search,origin),incoming):incoming;
      if(url.pathname.startsWith("/api/auth/")) return auth.handler(req);
      if(!url.pathname.startsWith("/api/vdc/")) throw missing();
      const parts=url.pathname.slice("/api/vdc/".length).split("/");
      const post=req.method==="POST";
      if(!post&&req.method!=="GET") return respond({error:"Méthode indisponible."},405);
      if(post&&req.headers.get("origin")!==origin) throw forbidden();
      const session=await auth.api.getSession({headers:req.headers});
      const current=session?await select<Member>(env.DB,"SELECT id,name,director,deputy,pastoral,birth_day,birth_month,show_birthday FROM member WHERE email=?",
        session.user.email.toLowerCase()):null;
      if(parts[0]==="inscriptions"&&parts.length===2){
        const kind=kindSchema.parse(parts[1]);
        if(post) await publicLimit(req,env,gateway);
        if(post) {await apply(env.DB,kind,await jsonBody(req));return respond({ok:true},201);}
        const {active,ceremonies}=await intake(env.DB,kind);
        return respond({active,ceremonies});
      }
      if(!current) throw new HttpError(401,"Connectez-vous pour accéder à l’espace équipe.");
      if(parts[0]==="repertoire-couples"){
        if(parts.length===1&&!post)return respond(await directoryList(env.DB,url.searchParams));
        if(parts.length===1){await createCouple(env.DB,await jsonBody(req));return respond({ok:true},201);}
        if(parts.length===2&&parts[1]==="import"&&post)return respond(await importCouples(env.DB,await jsonBody(req,2_000_000)));
        if(parts.length===2&&post&&/^[0-9a-f-]{36}$/.test(parts[1])){
          await editCouple(env.DB,parts[1],await jsonBody(req));return respond({ok:true});
        }
        throw missing();
      }
      if(parts[0]==="espace"&&parts.length===1&&!post) return respond({member:current,cases:await listCases(env.DB,current),team:await team(env.DB,current)});
      if(parts[0]==="equipe"&&parts[1]==="photo"){
        if(parts.length===2&&post){
          await updateProfilePhoto(env.DB,current.id,await jsonBody(req));
          return respond({ok:true});
        }
        if(parts.length===3&&!post&&/^[1-9]\d{0,14}$/.test(parts[2])) return await readProfilePhoto(env.DB,parts[2]);
        throw missing();
      }
      if(parts[0]==="inscription-interne"&&parts.length===2&&post) return respond(await apply(env.DB,parts[1],await jsonBody(req),current),201);
      if(parts[0]==="dossiers"&&parts.length===2&&!post) return respond(await caseDetail(env.DB,current,parts[1]));
      if(parts[0]==="dossiers"&&parts.length===3&&post){
        await updateCase(env.DB,current,parts[1],parts[2],await jsonBody(req));
        return respond({ok:true});
      }
      if(parts[0]==="equipe"&&parts.length===2&&post){
        await teamUpdate(env.DB,current,parts[1],await jsonBody(req));
        return respond({ok:true});
      }
      throw missing();
    }catch(error){
      if(error instanceof HttpError) return respond({error:error.message},error.status);
      if(error instanceof ZodError) return respond({error:error.issues[0]?.message||"Vérifiez les valeurs du formulaire."},400);
      // Avoid logging inputs, identities or dossier URLs.
      console.error(JSON.stringify({event:"vdc_request_error",type:error instanceof Error?error.name:"Unknown"}));
      return respond({error:"Le service a rencontré une erreur."},500);
    }
  },
};
