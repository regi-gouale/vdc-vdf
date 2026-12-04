import {casePath} from "../lib/case-address.ts";
import {organisationSchema} from "../lib/marriage-organisation.ts";
import {after} from "next/server";
import {dispatchRegistrationMail} from "./registration-mail.ts";
import {mailConfiguration} from "./usesend.ts";
import type {D1PreparedStatement} from "@cloudflare/workers-types";
import type {Database} from "./d1.ts";
import {z} from "zod";
import {ageAt,canEditCase,childOptions,clean,dateFr,decisions,id as idSchema,isoDay,kindSchema,optionalDay,readAnswers,required,stages,tasks,today} from "../lib/domain.ts";
import type {CaseDetail,Ceremony,DossierRow,InterviewNote,Member,Person} from "../lib/types.ts";
import {acceptsApplications,intakeField} from "../lib/intake.ts";
import {all,change,conflict,execute,forbidden,formatConfirmation,invalid,log,missing,select,settings} from "./lib.ts";

type StoredCase=Omit<CaseDetail,"answers"|"editable"|"canCheckDay"|"pastoral"|"note"|"notes"|"followers"|"checked"|"history"|"speakers">
  & {answers:string;note:string;assigned:number};
const assignedAccess="(d.ref=? OR EXISTS(SELECT 1 FROM follower f WHERE f.dossier_id=d.id AND f.member_id=?))";
const readAccess=`(? OR ${assignedAccess})`;
const join="dossier d LEFT JOIN couple_address address ON address.dossier_id=d.id JOIN member m ON m.id=d.ref LEFT JOIN ceremony c ON c.id=d.event_id";
const eventFields="address.original_title,address.number address_number,m.name ref_name,c.day event_day,c.place event_place";
const personFields="id,name,director,deputy,pastoral";
const whenCurrent="EXISTS (SELECT 1 FROM dossier WHERE id=? AND revision=?)";

function addNote(db:Database,id:string,revision:number,body:string){
  return execute(db,"INSERT INTO dossier_note(id,dossier_id,body) SELECT ?,?,? WHERE "+whenCurrent,
    crypto.randomUUID(),id,body,id,revision);
}

const marriageCheckField=`(SELECT json_group_array(json_object('status',mc.status,'item',mc.item))
    FROM marriage_check mc WHERE mc.dossier_id=d.id) marriage_checks`;

export async function listCases(db:Database, member:Member) {
  return all<DossierRow>(db,`SELECT d.formation,d.decision,${marriageCheckField},d.marriage_previous,d.marriage_status,d.id,d.kind,d.title,d.ref,d.stage,d.revision,d.action,d.due,d.birth,d.event_id,d.blessing_day,
    d.participation,d.photo,d.certificate,d.presence,${eventFields} FROM ${join}
    WHERE ${readAccess} ORDER BY d.due IS NULL,d.due,d.created_at DESC`,member.director,member.id,member.id);
}
async function find(db:Database,member:Member,id:string) {
  const d=await select<StoredCase>(db,`SELECT d.*,${marriageCheckField},${eventFields},${assignedAccess} assigned FROM ${join} WHERE d.id=? AND ${readAccess}`,
    member.id,member.id,id,member.director,member.id,member.id);
  if(!d) throw missing();
  return d;
}
async function checks(db:Database,id:string){
  const items=await all<{item:string;name:string;checked_at:string}>(db,"SELECT c.item,m.name,c.checked_at FROM checklist c JOIN member m ON m.id=c.member_id WHERE c.dossier_id=?",id);
  return Object.fromEntries(items.map(({item,...value})=>[item,value]));
}
export async function caseDetail(db:Database,member:Member,id:string):Promise<CaseDetail>{
  const {answers,note,assigned,...d}=await find(db,member,id);
  const editable=canEditCase(member,d.ref);
  const [followers,checked,history,speakers,savedNotes,flow]=await Promise.all([
    all<Person>(db,`SELECT m.${personFields.replaceAll(",",",m.")} FROM follower f JOIN member m ON m.id=f.member_id WHERE f.dossier_id=? AND m.removed_at IS NULL ORDER BY m.name`,id),
    checks(db,id),
    all<CaseDetail["history"][number]>(db,"SELECT a.label,a.created_at,m.name FROM activity a LEFT JOIN member m ON m.id=a.actor WHERE a.dossier_id=? ORDER BY a.id DESC",id),
    select<CaseDetail["speakers"]>(db,"SELECT moderator,preacher FROM ceremony_team WHERE dossier_id=?",id),
    editable?all<InterviewNote>(db,"SELECT id,body,created_at,updated_at FROM dossier_note WHERE dossier_id=? ORDER BY created_at,rowid",id):[],
    d.kind==="enfants"?null:select<{nodes:string}>(db,"SELECT nodes FROM marriage_flow WHERE kind=?",d.kind),
  ]);
  const notes=note.trim()?[{id:"legacy",body:note,created_at:null,updated_at:null},...savedNotes]:savedNotes;
  return {...d,marriage_flow:flow?JSON.parse(flow.nodes):undefined,answers:JSON.parse(answers),...(editable?{note,notes}:{}),editable,canCheckDay:editable||!!assigned,
    pastoral:editable&&!!member.pastoral,followers,checked,history,speakers};
}
export async function intake(db:Database,kind:unknown){
  const selected=kindSchema.parse(kind);
  const config=await settings(db);
  const ceremonies=selected==="enfants"?await all<Ceremony>(db,"SELECT id,day,place FROM ceremony WHERE open=1 AND day>=? ORDER BY day",today()):[];
  const recipient=config?.[intakeField[selected]];
  const formations=selected==="enfants"?[]:(await all<{name:string}>(db,"SELECT name FROM marriage_training WHERE opens<=? AND audience IN (?,'both') ORDER BY name",today(),selected)).map(row=>row.name);
  return {formations,active:(selected==="enfants"||formations.length>0)&&acceptsApplications(selected,recipient,ceremonies.length>0),ceremonies,recipient};
}
export async function apply(db:Database, kind:unknown, values:Record<string,unknown>, origin:string, member?:Member) {
  const selected=kindSchema.parse(kind);
  const {active,ceremonies,recipient,formations}=await intake(db,kind);
  if(!active||!recipient) throw conflict("Les inscriptions à ce parcours sont fermées.");
  if (values.website) return {};
  const formation=selected==="enfants"?null:z.string().min(1).max(80).parse(values.formation);
  if(formation&&!formations.includes(formation))throw conflict("Les inscriptions à cette formation ne sont pas ouvertes pour ce parcours.");
  const answers=readAnswers(selected,values.answers,true);
  const result:ReturnType<typeof execute>[]=[];
  let first:string|undefined;
  const create=(title:string,action:string,event:string|null,family:string|null,birth:string|null,known:string)=>{
    const id=crypto.randomUUID();
    first??=id;
    result.push(execute(db,`INSERT INTO dossier(id,kind,title,ref,answers,action,event_id,family_id,birth,known,formation)
      VALUES(?,?,?,COALESCE(
        (SELECT id FROM member WHERE id=? AND removed_at IS NULL),
        (SELECT ${intakeField[selected]} FROM settings WHERE id=1)
      ),?,?,?,?,?,?,?)`,id,selected,title,recipient,JSON.stringify(answers),action,event,family,birth,known,formation),
      log(db,id,member?.id??null,"Inscription enregistrée"));
  };
  if(selected==="enfants"){
    const event=ceremonies.find(c=>c.id===values.event);
    if(!event) throw conflict("Cette cérémonie n’accepte plus d’inscriptions.");
    const children=z.array(z.object({name:required(160),birth:isoDay})).min(1).max(8).parse(values.children);
    const known=member?z.enum(["yes","no","unknown"]).parse(values.known??"unknown"):"unknown";
    const family=crypto.randomUUID();
    for(const child of children){
      if(child.birth>today()||child.birth>event.day||child.birth<"1900-01-01") throw invalid("Vérifiez la date de naissance de l’enfant.");
      const action=ageAt(child.birth,event.day).check?"Vérifier l’âge au jour de la cérémonie":
        known==="no"?"Programmer l’entretien d’accueil":"Confirmer la participation avec la famille";
      create(child.name,action,event.id,family,child.birth,known);
    }
  } else {
    create([answers.first+" "+answers.last,answers.partner].filter(Boolean).join(" & "),"Examiner la nouvelle inscription",null,null,null,"unknown");
  }
  if(first&&answers.email&&mailConfiguration()){
    const dossierId=first;
    result.push(execute(db,"INSERT INTO registration_mail(dossier_id,audience,recipient) VALUES (?,'applicant',?)",
      dossierId,answers.email));
    result.push(execute(db,"INSERT INTO registration_mail(dossier_id,audience,recipient) SELECT d.id,'referrer',m.email FROM dossier d JOIN member m ON m.id=d.ref WHERE d.id=?",
      dossierId));
    await db.batch(result);
    after(async()=>{
      try{
        await dispatchRegistrationMail(db,origin,dossierId);
      }catch{
        console.error(JSON.stringify({event:"vdc_registration_mail_dispatch_error"}));
      }
    });
  }else{
    await db.batch(result);
  }
  if(!first||!member||(!member.director&&member.id!==recipient))return {};
  const address=selected==="enfants"?null:await select<{original_title:string;address_number:number}>(db,"SELECT original_title,number address_number FROM couple_address WHERE dossier_id=?",first);
  return {id:first,path:casePath({id:first,...address})};
}

export async function updateCase(db:Database,member:Member,id:string,op:string,input:Record<string,unknown>) {
  const d=await find(db,member,id);
  const editable=canEditCase(member,d.ref);
  if(op==="check"){
    if(!editable&&!d.assigned)throw forbidden();
    return checklist(db,member,d,input,editable);
  }
  if(!editable)throw forbidden();
  const revision=z.number().int().nonnegative().parse(input.revision);
  if(revision!==d.revision) throw conflict("Le dossier a été modifié. Rechargez-le avant de réessayer.");
  const update=(label:string,values:Record<string,string|number|null>,before?:D1PreparedStatement[])=>change(db,d,member.id,label,values,before);
  const couple=d.kind!=="enfants";
  switch(op){
    case "organisation":{
      if(!couple)throw missing();
      const patch=organisationSchema.parse(input.values);
      return update("Carnet de suivi du couple mis à jour",{marriage_organisation:JSON.stringify({...JSON.parse(d.marriage_organisation??"{}"),...patch})});
    }
    case "suivi":{
      if(!couple||d.stage===6) throw conflict("Ce dossier ne permet plus cette modification.");
      const form=z.object({title:required(320),coach:clean(180),action:required(180),due:optionalDay}).parse(input);
      return update("Suivi du dossier mis à jour",{...form,due:form.due||null});
    }
    case "note":
      return update("Notes d’entretien mises à jour",{note:clean(12000).parse(input.note)});
    case "notes":{
      const {body,id:noteId}=z.object({body:required(12000),id:idSchema.optional()}).parse(input);
      if(!noteId)return update("Note d’entretien ajoutée",{},[addNote(db,id,revision,body)]);
      if(noteId==="legacy"){
        if(!d.note.trim())throw missing();
        return update("Note d’entretien modifiée",{note:body});
      }
      if(!await select(db,"SELECT id FROM dossier_note WHERE id=? AND dossier_id=?",noteId,id))throw missing();
      return update("Note d’entretien modifiée",{},[
        execute(db,"UPDATE dossier_note SET body=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND dossier_id=? AND "+whenCurrent,
          body,noteId,id,id,revision),
      ]);
    }
    case "contact":
      return update("Coordonnées mises à jour",{answers:JSON.stringify(readAnswers(d.kind,input.answers))});
    case "equipe":{
      const followers=[...new Set(z.array(z.number().int().positive()).max(100).parse(input.followers))];
      if(followers.includes(d.ref)) throw invalid("Le référent est déjà affecté.");
      const result=await db.batch([
        execute(db,"DELETE FROM follower WHERE dossier_id=? AND "+whenCurrent,id,id,revision),
        ...followers.map(target=>execute(db,"INSERT INTO follower(dossier_id,member_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL) AND "+whenCurrent,id,target,target,id,revision)),
        execute(db,"UPDATE dossier SET revision=revision+1 WHERE id=? AND revision=?",id,revision),
        log(db,id,member.id,"Équipe de suivi mise à jour",true),
      ]);
      if(!result.at(-2)?.meta.changes) throw conflict("Le dossier a changé. Rechargez-le avant de réessayer.");
      return;
    }
    case "avancer":{
      if(d.kind!=="enfants"&&d.stage<4){
        const managed=await select(db,"SELECT 1 FROM marriage_flow f,json_each(f.nodes) n WHERE kind=? AND n.value->>'$.id'='etape-4'",d.kind);
        if(managed)throw conflict("Validez les sous-étapes depuis le suivi Mariage.");
        const stage=d.stage+1;
        return update("Étape ouverte · "+stages[d.kind][stage],{stage,action:stages[d.kind][stage],due:null});
      }
      if(couple&&d.stage===5&&d.blessing_day&&d.blessing_day<=today()&&(await checks(db,id)).civil){
        return update("Dossier clôturé",{stage:6,action:"Dossier clôturé",due:null});
      }
      throw conflict("Les étapes requises doivent être terminées.");
    }
    case "decider":{
      if(!member.pastoral) throw forbidden();
      if(!couple||d.stage!==4) throw conflict("Le dossier doit être à l’étape de validation pastorale.");
      const form=z.object({decision:z.enum(["approved","more","waiting"]),day:optionalDay,followup:clean(180).optional(),note:clean(1200).optional()}).parse(input);
      if(form.decision!=="waiting"&&(!form.day||form.day>today())) throw invalid("Renseignez la date de la décision.");
      if(form.decision==="more"&&!form.followup) throw invalid("Renseignez la suite à donner.");
      const action=form.decision==="approved"?"Informer le couple de la validation":
        form.decision==="more"?form.followup!:"Relancer pour la décision pastorale";
      return update(decisions[form.decision]+(form.day?" · "+dateFr(form.day):""),{
        decision:form.decision,decision_date:form.decision==="waiting"?null:form.day||null,
        stage:form.decision==="approved"?5:4,action,due:null,
      },form.note?[addNote(db,id,revision,form.note)]:[]);
    }
    case "date":{
      if(!member.pastoral) throw forbidden();
      if(!couple||d.stage!==5||d.decision!=="approved") throw conflict("Validez le parcours avant de renseigner la date.");
      const form=z.object({day:isoDay,time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),place:required(180)}).parse(input);
      return update(formatConfirmation(form.day),{blessing_day:form.day,blessing_time:form.time,blessing_place:form.place,
        date_confirmed_on:today(),action:d.action==="Confirmer la date avec les pasteurs"?"Faire valider le déroulé":d.action});
    }
    case "informer":
      if(!couple||d.stage!==5||d.action!=="Informer le couple de la validation") throw conflict("Cette action n’est plus en cours.");
      return update("Couple informé de la validation",{action:d.blessing_day?"Faire valider le déroulé":"Confirmer la date avec les pasteurs",due:null});
    case "intervenants":{
      if(!couple||d.stage!==5||!d.blessing_day) throw conflict("Confirmez d’abord la date.");
      const form=z.object({moderator:required(120),preacher:required(120)}).parse(input);
      const result=await db.batch([
        execute(db,`INSERT INTO ceremony_team SELECT ?,?,? WHERE ${whenCurrent}
          ON CONFLICT(dossier_id) DO UPDATE SET moderator=excluded.moderator,preacher=excluded.preacher`,id,form.moderator,form.preacher,id,revision),
        execute(db,"INSERT OR IGNORE INTO checklist(dossier_id,item,member_id) SELECT ?,'speakers',? WHERE "+whenCurrent,id,member.id,id,revision),
        execute(db,"UPDATE dossier SET revision=revision+1 WHERE id=? AND revision=?",id,revision),
        log(db,id,member.id,"Intervenants confirmés par les pasteurs consignés",true),
      ]);
      if(!result[2].meta.changes) throw conflict("Le dossier a changé. Rechargez-le avant de réessayer.");
      return;
    }
    case "enfant":
    case "presence":{
      if(couple||!d.event_day) throw missing();
      const schema=z.object({title:required(160),birth:isoDay,known:z.enum(["yes","no","unknown"]),
        presence:z.enum(childOptions.presence),photo:z.enum(childOptions.photo),participation:z.enum(childOptions.participation),
        certificate:z.enum(childOptions.certificate),action:clean(180).optional()});
      const form=op==="enfant"?schema.parse(input):attendance(d,input,schema);
      if(form.birth<"1900-01-01"||form.birth>today()||form.birth>d.event_day) throw invalid("Vérifiez la date de naissance.");
      if(form.presence!=="unmarked"&&form.participation!=="confirmed") throw invalid("Confirmez d’abord la participation.");
      if(form.certificate==="given"&&form.presence!=="present") throw invalid("Pointez la présence avant la remise du certificat.");
      const action=form.action||(form.participation!=="confirmed"?
        ageAt(form.birth,d.event_day).check?"Vérifier l’âge au jour de la cérémonie":"Confirmer la participation avec la famille":
        form.certificate==="given"?"Présentation terminée":form.presence==="absent"?"Suivre l’absence":
        form.photo!=="sent"?"Suivre la transmission de la photo au multimédia":form.certificate==="draft"?"Préparer le certificat":"Vérifier la présence et la remise du certificat");
      return update("Suivi de l’enfant mis à jour",{...form,action});
    }
    default: throw missing();
  }
}
function attendance<T extends z.ZodType>(d:StoredCase,input:Record<string,unknown>,schema:T):z.output<T>{
  const form=z.object({presence:z.enum(childOptions.presence),given:z.boolean()}).parse(input);
  return schema.parse({...d,presence:form.presence,action:"",
    certificate:form.given?"given":d.certificate==="given"?"ready":d.certificate});
}
async function checklist(db:Database,m:Member,d:StoredCase,input:Record<string,unknown>,editable:boolean){
  if(d.kind==="enfants"||d.stage!==5||!d.blessing_day) throw conflict("Confirmez la date de la bénédiction.");
  const {section,item,checked}=z.object({section:z.enum(["prep","avant","pendant","apres"]),item:idSchema,checked:z.boolean()}).parse(input);
  const definition=tasks[section].find(row=>row[0]===item);
  if(!definition) throw missing();
  if(section==="prep"){
    if(!editable)throw forbidden();
    if(item==="speakers")throw invalid("Renseignez les intervenants.");
  }
  const active=" AND EXISTS(SELECT 1 FROM dossier WHERE id=? AND stage=5)";
  const prerequisite=checked&&item==="signal"?" AND EXISTS(SELECT 1 FROM checklist WHERE dossier_id=? AND item='civil')":
    !checked&&item==="civil"?" AND NOT EXISTS(SELECT 1 FROM checklist WHERE dossier_id=? AND item='signal')":"";
  const guard=prerequisite?[d.id]:[];
  const mutation=checked?
    execute(db,"INSERT OR IGNORE INTO checklist(dossier_id,item,member_id) SELECT ?,?,? WHERE 1"+active+prerequisite,d.id,item,m.id,d.id,...guard):
    execute(db,"DELETE FROM checklist WHERE dossier_id=? AND item=?"+active+prerequisite,d.id,item,d.id,...guard);
  const [result]=await db.batch([mutation,log(db,d.id,m.id,(checked?"Vérifié · ":"À revoir · ")+definition[1],true)]);
  if(!result.meta.changes&&prerequisite){
    const current=await checks(db,d.id);
    if(checked&&!current.civil) throw conflict("Vérifiez l’attestation de mariage civil avant le signal.");
    if(!checked&&current.signal) throw conflict("Retirez d’abord le pointage du signal.");
  }
  if(item==="runbook"&&checked){
    await execute(db,"UPDATE dossier SET action=?,revision=revision+1 WHERE id=? AND action=?",
      "Faire le point sur la préparation du jour J",d.id,"Faire valider le déroulé").run();
  }
}
