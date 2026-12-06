import {marriageSession} from "./marriage-session.ts";
import {marriageFlow} from "./marriage-flow.ts";
import {ZodError} from "zod";
import type {Member} from "../lib/types.ts";
import {kindSchema} from "../lib/domain.ts";
import {apply,caseDetail,intake,listCases,updateCase} from "./cases.ts";
import {effectivePermissions,sections,caseSection, type Section} from "../lib/workspace-access.ts";
import {all,HttpError,forbidden,jsonBody,missing,select} from "./lib.ts";
import {readProfilePhoto,updateProfilePhoto} from "./profile-photo.ts";
import {manageCoach,coachingRecord,createCouple,directoryList,editCouple,importCouples} from "./couple-directory.ts";
import {team,teamUpdate} from "./team.ts";

import {clientIpHeader,getRuntime} from "./runtime.ts";
import {permitted} from "./routes.ts";
import {acceptInvitation,inviteMember} from "./team-invitation.ts";

import type {Database} from "./d1.ts";

function respond(payload:unknown,status=200){
  return Response.json(payload,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
async function publicLimit(req:Request,db:Database,secret:string){
  // Vercel supplies this header at its edge.
  const ip=req.headers.get(clientIpHeader)?.split(",")[0].trim()||"unspecified";
  const now=Math.floor(Date.now()/1000);
  const bucket=Math.floor(now/3600);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret+"\0"+ip+"\0"+bucket));
  const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
  const result=await db.batch([
    db.prepare("DELETE FROM public_rate WHERE expires<?").bind(now),
    db.prepare("INSERT INTO public_rate VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits").bind(key,(bucket+1)*3600),
  ]);
  if(Number((result[1].results[0] as {hits?:number}|undefined)?.hits)>40) throw new HttpError(429,"Trop de demandes. Réessayez plus tard.");
}

export async function handleBusiness(req:Request,parts:string[]){
  try{
    if(!permitted("vdc/"+parts.join("/"),req.method))throw missing();
    const runtime=await getRuntime();
    if(!runtime)return respond({error:"Configuration du service incomplète."},503);
    const {db,auth,origin,secret}=runtime;
    const post=req.method==="POST";
    if(post&&req.headers.get("origin")!==origin)throw forbidden();
    if(parts[0]==="invitation"){
      await publicLimit(req,db,secret);
      return respond(await acceptInvitation(db,secret,await jsonBody(req,2048)),201);
    }
    const url=new URL(req.url);
    const session=await auth.api.getSession({headers:req.headers});
    const current=session?await select<Member & {workspace_permissions:string|null}>(db,"SELECT workspace_permissions,id,name,director,deputy,pastoral,birth_day,birth_month,show_birthday FROM member WHERE email=? AND removed_at IS NULL",
      session.user.email.toLowerCase()):null;
    if(parts[0]==="inscriptions"&&parts.length===2){
      const kind=kindSchema.parse(parts[1]);
      if(post) await publicLimit(req,db,secret);
      if(post) {await apply(db,kind,await jsonBody(req),origin);return respond({ok:true},201);}
      const {active,ceremonies,formations}=await intake(db,kind);
      const linked=kind!=="enfants"&&url.searchParams.get("formation");
      if(linked)return respond({active:active&&formations.includes(linked),formations:formations.filter(name=>name===linked),ceremonies});
      return respond({active,ceremonies,formations});
    }
    if(!current||!session) throw new HttpError(401,"Connectez-vous pour accéder à l’espace équipe.");
    const assignments=await all<{pole:string}>(db,"SELECT pole FROM assignment WHERE member_id=?",current.id);
    const permissions=effectivePermissions(current.director,assignments.map(row=>row.pole),current.workspace_permissions);
    const access=(Object.keys(sections) as Section[]).filter(key=>permissions.includes(key));
    function requireSection(section:Section){if(!access.includes(section))throw forbidden();}
    if(parts[0]==="inscription-interne")requireSection(caseSection(parts[1]));
    if(parts[0]==="dossiers"){
      const dossier=await select<{kind:string}>(db,"SELECT kind FROM dossier WHERE id=?",parts[1]);
      if(!dossier||!access.includes(caseSection(dossier.kind)))throw missing();
    }
    if(parts[0]==="equipe"&&parts[1]==="organigramme"){if(!permissions.includes("teamShortcut"))throw forbidden();}
    if(parts[0]==="mariage"){requireSection("couples");if(parts[1]==="session")return respond(await marriageSession(db,current.id,url.searchParams,post?await jsonBody(req):null));return respond(await marriageFlow(db,current,parts,post?await jsonBody(req):null));}
    if(parts[0]==="equipe"&&parts[1]==="ceremonie")requireSection("enfants");
    const canCoach=access.includes("repertoire-couples")&&(!!current.director||assignments.some(row=>row.pole==="Vie de couple"));
    if(parts[0]==="repertoire-couples"){
      requireSection("repertoire-couples");
      if(parts[1]==="coachs"&&post){
        if(!canCoach)throw forbidden();
        return respond(await manageCoach(db,await jsonBody(req)));
      }
      if(parts[1]==="suivi"){
        if(!canCoach)throw forbidden();
        if(parts.length===2)return respond(await directoryList(db,url.searchParams,true));
        return respond(await coachingRecord(db,parts[2],current.name,post?await jsonBody(req):undefined));
      }
      if(parts.length===1&&!post)return respond(await directoryList(db,url.searchParams));
      if(parts.length===1){await createCouple(db,await jsonBody(req));return respond({ok:true},201);}
      if(parts.length===2&&parts[1]==="import"&&post)return respond(await importCouples(db,await jsonBody(req,2_000_000)));
      if(parts.length===2&&post&&/^[0-9a-f-]{36}$/.test(parts[1])){
        await editCouple(db,parts[1],await jsonBody(req));return respond({ok:true});
      }
      throw missing();
    }
    if(parts[0]==="espace"&&parts.length===1&&!post) {
      const [rows,data,families]=await Promise.all([listCases(db,current),team(db,current),
        current.director?select<{total:number}>(db,"SELECT count(*) AS total FROM couple_directory"):null]);
      const teamAccess=permissions.includes("teamShortcut");
      const needsRoster=teamAccess||access.some(key=>["couples","enfants"].includes(key));
      return respond({member:current,access,permissions,canCoach,openFormCount:access.includes("formulaires")?Object.values(data.intake).filter(Boolean).length:undefined,families:families?.total,cases:rows.filter(row=>access.includes(caseSection(row.kind))),
        team:{...data,people:needsRoster?data.people:data.people.filter(person=>person.id===current.id),
          assignments:teamAccess?data.assignments:[],birthdays:teamAccess||access.includes("equipe")?data.birthdays:[],
          intake:permissions.includes("formsShortcut")?data.intake:{fiances:false,regularisation:false,enfants:false},
          ceremonies:access.includes("enfants")?data.ceremonies:[]}});
    }
    if(parts[0]==="equipe"&&parts[1]==="photo"){
      if(parts.length===2&&post){
        if(!permissions.includes("photoShortcut"))throw forbidden();
        await updateProfilePhoto(db,current.id,await jsonBody(req));
        return respond({ok:true});
      }
      if(parts.length===3&&!post&&/^[1-9]\d{0,14}$/.test(parts[2])) return await readProfilePhoto(db,parts[2]);
      throw missing();
    }
    if(parts[0]==="inscription-interne"&&parts.length===2&&post) return respond(await apply(db,parts[1],await jsonBody(req),origin,current),201);
    if(parts[0]==="dossiers"&&parts.length===2&&!post) return respond(await caseDetail(db,current,parts[1]));
    if(parts[0]==="dossiers"&&parts.length===3&&post){
      await updateCase(db,current,parts[1],parts[2],await jsonBody(req));
      return respond({ok:true});
    }
    if(parts[0]==="equipe"&&parts[1]==="inviter"){
      if(!current.director)throw forbidden();
      await inviteMember(db,origin,secret,await jsonBody(req,2048));
      return respond({ok:true},201);
    }
    if(parts[0]==="equipe"&&parts.length===2&&post){
      await teamUpdate(db,current,session.user.id,parts[1],await jsonBody(req));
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
}
