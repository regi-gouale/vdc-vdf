import type {Database} from "./d1.ts";
import {effectivePermissions,permissionKeys} from "../lib/workspace-access.ts";
import {z} from "zod";
import {accountEmail,accountPassword,createCollaborator,displayName} from "./accounts.ts";
import {removeTeamMember} from "./member-removal.ts";
import {id,isoDay,kindSchema,poles,required,roles,today} from "../lib/domain.ts";
import {upcomingBirthdays,type SharedBirthday} from "../lib/dates.ts";
import {acceptsApplications,intakeField} from "../lib/intake.ts";
import type {Ceremony,Member,TeamPerson} from "../lib/types.ts";
import {all,conflict,execute,forbidden,invalid,select,settings} from "./lib.ts";

async function birthdayList(db:Database,day:string) {
  const rows=await all<SharedBirthday>(db,"SELECT name,birth_day,birth_month FROM member WHERE removed_at IS NULL AND show_birthday=1 AND birth_day IS NOT NULL AND birth_month IS NOT NULL");
  return upcomingBirthdays(rows,day);
}
export async function team(db:Database,m:Member) {
  const currentDay=today();
  const [config,people,assignments,birthdays,ceremonies,openTrainings]=await Promise.all([
    settings(db),all<TeamPerson & {workspace_permissions?:string|null}>(db,`SELECT m.id,m.name,m.director,m.deputy,m.pastoral,p.version AS photo_version${m.director?",m.email,m.workspace_permissions":""}
      FROM member m LEFT JOIN member_photo p ON p.member_id=m.id WHERE m.removed_at IS NULL ORDER BY m.name`),
    all<{member_id:number;name:string;pole:string;role:string}>(db,"SELECT a.*,m.name FROM assignment a JOIN member m ON m.id=a.member_id WHERE m.removed_at IS NULL ORDER BY m.name"),
    birthdayList(db,currentDay),all<Ceremony>(db,"SELECT id,day,place,open FROM ceremony ORDER BY (day<?),day",currentDay),
    all<{audience:string}>(db,"SELECT DISTINCT audience FROM marriage_training WHERE opens<=?",currentDay),
  ]);
  const hasPublicCeremony=ceremonies.some(event=>event.open&&event.day>=currentDay);
  const intake={
    fiances:openTrainings.some(t=>t.audience==="both"||t.audience==="fiances")&&acceptsApplications("fiances",config?.fiances_intake,hasPublicCeremony),
    regularisation:openTrainings.some(t=>t.audience==="both"||t.audience==="regularisation")&&acceptsApplications("regularisation",config?.regularisation_intake,hasPublicCeremony),
    enfants:acceptsApplications("enfants",config?.child_intake,hasPublicCeremony),
  };
  return {people:people.map(({workspace_permissions,...person})=>m.director?{...person,
    permissions:effectivePermissions(person.director,assignments.filter(row=>row.member_id===person.id).map(row=>row.pole),workspace_permissions??null)}:person),assignments,birthdays,ceremonies,intake,hasPublicCeremony,
    manage:!!(m.director||m.deputy&&config?.delegate),config:m.director?config:null};
}
const personId=z.number().int().positive();
const formReceptionSchema=z.strictObject({kind:kindSchema,recipient:personId.nullable(),expectedRecipient:personId.nullable()});

async function updateFormReception(db:Database,input:Record<string,unknown>){
  const {kind,recipient,expectedRecipient}=formReceptionSchema.parse(input);
  const field=intakeField[kind];
  const marriage=kind!=="enfants";
  const otherField=kind==="fiances"?intakeField.regularisation:intakeField.fiances;
  const legacy=marriage?`,marriage_intake=CASE WHEN ${otherField}=? THEN ${otherField} ELSE NULL END`:"";
  const ceremony="EXISTS(SELECT 1 FROM ceremony WHERE open=1 AND day>=?)";
  const day=today();
  const updated=await execute(db,`UPDATE settings SET ${field}=?${legacy}
    WHERE id=1 AND ${field} IS ?
    AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL))
    ${marriage?"":`AND (? IS NULL OR ${ceremony})`}
    RETURNING id`,recipient,...(marriage?[recipient]:[]),expectedRecipient,recipient,recipient,
    ...(marriage?[]:[recipient,day])).first();
  if(updated)return updated;
  if(recipient&&!await select(db,`SELECT id FROM member WHERE id=? AND removed_at IS NULL`,recipient)){
    throw invalid("Sélectionnez un membre de l’équipe.");
  }
  if(recipient&&!marriage&&!await select(db,`SELECT 1 WHERE ${ceremony}`,day)){
    throw conflict("Ouvrez les inscriptions d’une cérémonie à venir avant d’ouvrir ce formulaire.");
  }
  throw conflict("Le réglage de ce formulaire a changé. Actualisez la page, puis réessayez.");
}
const collaboratorSchema=z.strictObject({name:displayName.optional(),email:accountEmail,password:accountPassword});

export async function teamUpdate(db:Database,m:Member,userId:string,op:string,input:Record<string,unknown>){
  if(op==="permissions"){
    if(!m.director)throw forbidden();
    const keys=z.enum(permissionKeys);
    const {target,permissions}=z.strictObject({target:personId,permissions:z.array(keys).max(permissionKeys.length)}).parse(input);
    const result=await execute(db,"UPDATE member SET workspace_permissions=? WHERE id=? AND director=0 AND removed_at IS NULL RETURNING id",
      JSON.stringify([...new Set(permissions)]),target).first();
    if(!result)throw invalid("Sélectionnez un membre actif.");
    return;
  }
  if(op==="nom"){
    const {name}=z.strictObject({name:displayName.min(1,"Saisissez votre nom d’affichage.")}).parse(input);
    const [,member]=await db.batch([
      execute(db,`UPDATE "user" SET name=?,updatedAt=? WHERE id=?
        AND EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL AND email=lower("user".email))`,name,Date.now(),userId,m.id),
      execute(db,"UPDATE member SET name=? WHERE id=? AND changes()=1",name,m.id),
    ]);
    if(!member.meta.changes)throw conflict("Rechargez votre compte avant de modifier votre nom.");
    return;
  }
  if(op==="compte"){
    if(!m.director)throw forbidden();
    return createCollaborator(db,collaboratorSchema.parse(input));
  }
  const config=await settings(db);
  const manage=m.director||(m.deputy&&config?.delegate);
  if(op==="anniversaire"){
    const data=z.object({day:z.number().int().min(1).max(31).nullable(),month:z.number().int().min(1).max(12).nullable(),share:z.boolean()}).parse(input);
    if(data.day!==null||data.month!==null||data.share){
      if(!data.day||!data.month||data.day>new Date(Date.UTC(2000,data.month,0)).getUTCDate()) throw invalid("Choisissez un jour et un mois valides.");
    }
    return execute(db,"UPDATE member SET birth_day=?,birth_month=?,show_birthday=? WHERE id=?",data.day,data.month,+data.share,m.id).run();
  }
  if(op==="organigramme"&&manage){
    const data=z.object({target:personId,assignments:z.array(z.object({pole:z.enum(poles),role:z.enum(roles)})).max(5)}).parse(input);
    if(!await select(db,"SELECT id FROM member WHERE id=? AND removed_at IS NULL",data.target)) throw invalid("Sélectionnez un membre de l’équipe.");
    const assignments=new Map(data.assignments.map(a=>[a.pole,a.role]));
    return db.batch([
      execute(db,"DELETE FROM assignment WHERE member_id=?",data.target),
      ...[...assignments].map(([pole,role])=>execute(db,"INSERT INTO assignment SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL)",data.target,pole,role,data.target)),
    ]);
  }
  if(op==="ceremonie"&&manage){
    const data=z.object({id:id.optional(),day:isoDay,place:required(160),open:z.boolean()}).parse(input);
    const target=data.id||crypto.randomUUID();
    const birth=await select<{birth:string|null}>(db,"SELECT MAX(birth) birth FROM dossier WHERE event_id=?",target);
    if(birth?.birth&&birth.birth>data.day) throw conflict("Cette date précède la naissance d’un enfant inscrit.");
    return execute(db,"INSERT INTO ceremony VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET day=excluded.day,place=excluded.place,open=excluded.open",
      target,data.day,data.place,+data.open,m.id).run();
  }
  if(!m.director) throw forbidden();
  if(op==="retirer")return removeTeamMember(db,m,input);
  if(op==="habilitation"){
    const {target,pastoral}=z.strictObject({target:personId,pastoral:z.boolean()}).parse(input);
    const updated=await execute(db,`UPDATE member SET pastoral=? WHERE id=? AND director=0 AND removed_at IS NULL
      RETURNING id`,+pastoral,target).first();
    if(!updated)throw invalid("Sélectionnez un collaborateur de l’équipe.");
    return updated;
  }
  if(op==="delegation"){
    const {deputy,delegate}=z.object({deputy:personId.nullable(),delegate:z.boolean()}).parse(input);
    if(deputy&&!await select(db,"SELECT id FROM member WHERE id=? AND removed_at IS NULL AND director=0",deputy)) throw invalid("Sélectionnez un adjoint.");
    return db.batch([
      execute(db,"UPDATE member SET deputy=CASE WHEN id=? AND removed_at IS NULL THEN 1 ELSE 0 END WHERE deputy=1 OR id=?",deputy,deputy),
      execute(db,"UPDATE settings SET delegate=? WHERE id=1",+(!!deputy&&delegate)),
    ]);
  }
  if(op==="reception"){
    if("kind" in input)return updateFormReception(db,input);
    const {fiances,regularisation,children}=z.strictObject({
      fiances:personId.nullable(),regularisation:personId.nullable(),children:personId.nullable(),
    }).parse(input);
    // An older deployment can only route marriage forms safely when both use the same recipient.
    const shared=fiances===regularisation?fiances:null;
    const updated=await execute(db,`UPDATE settings SET fiances_intake=?,regularisation_intake=?,child_intake=?,marriage_intake=? WHERE id=1
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND removed_at IS NULL))
      RETURNING id`,fiances,regularisation,children,shared,fiances,fiances,regularisation,regularisation,children,children).first();
    if(updated)return updated;
    if(fiances&&!await select(db,"SELECT id FROM member WHERE id=? AND removed_at IS NULL",fiances)) throw invalid("Sélectionnez un référent EP1MR dans l’équipe.");
    if(regularisation&&!await select(db,"SELECT id FROM member WHERE id=? AND removed_at IS NULL",regularisation)) throw invalid("Sélectionnez un référent EP1MT dans l’équipe.");
    if(children&&!await select(db,"SELECT id FROM member WHERE id=? AND removed_at IS NULL",children)) throw invalid("Sélectionnez un référent de présentation.");
    throw conflict("Rechargez les paramètres avant de choisir les référents.");
  }
  throw forbidden();
}
