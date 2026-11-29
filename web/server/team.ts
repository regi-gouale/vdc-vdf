import type {Database} from "./d1.ts";
import {hashPassword} from "better-auth/crypto";
import {z} from "zod";
import {passwordMaxLength,passwordMinLength} from "../lib/account-password.ts";
import {id,isoDay,kindSchema,poles,required,roles,today} from "../lib/domain.ts";
import {upcomingBirthdays,type SharedBirthday} from "../lib/dates.ts";
import {acceptsApplications,intakeField} from "../lib/intake.ts";
import type {Ceremony,Member,TeamPerson} from "../lib/types.ts";
import {all,conflict,execute,forbidden,invalid,select,settings} from "./lib.ts";

async function birthdayList(db:Database,day:string) {
  const rows=await all<SharedBirthday>(db,"SELECT name,birth_day,birth_month FROM member WHERE show_birthday=1 AND birth_day IS NOT NULL AND birth_month IS NOT NULL");
  return upcomingBirthdays(rows,day);
}
export async function team(db:Database,m:Member) {
  const currentDay=today();
  const [config,people,assignments,birthdays,ceremonies]=await Promise.all([
    settings(db),all<TeamPerson>(db,`SELECT m.id,m.name,m.director,m.deputy,m.pastoral,p.version AS photo_version${m.director?",m.email":""}
      FROM member m LEFT JOIN member_photo p ON p.member_id=m.id ORDER BY m.name`),
    all<{member_id:number;name:string;pole:string;role:string}>(db,"SELECT a.*,m.name FROM assignment a JOIN member m ON m.id=a.member_id ORDER BY m.name"),
    birthdayList(db,currentDay),all<Ceremony>(db,"SELECT id,day,place,open FROM ceremony ORDER BY (day<?),day",currentDay),
  ]);
  const hasPublicCeremony=ceremonies.some(event=>event.open&&event.day>=currentDay);
  const intake={
    fiances:acceptsApplications("fiances",config?.fiances_intake,hasPublicCeremony),
    regularisation:acceptsApplications("regularisation",config?.regularisation_intake,hasPublicCeremony),
    enfants:acceptsApplications("enfants",config?.child_intake,hasPublicCeremony),
  };
  return {people,assignments,birthdays,ceremonies,intake,hasPublicCeremony,
    manage:!!(m.director||m.deputy&&config?.delegate),config:m.director?config:null};
}
const personId=z.number().int().positive();
const formReceptionSchema=z.strictObject({kind:kindSchema,recipient:personId.nullable(),expectedRecipient:personId.nullable()});

async function updateFormReception(db:Database,input:Record<string,unknown>){
  const {kind,recipient,expectedRecipient}=formReceptionSchema.parse(input);
  const field=intakeField[kind];
  const marriage=kind!=="enfants";
  const eligible=marriage?"id=? AND pastoral=1":"id=?";
  const otherField=kind==="fiances"?intakeField.regularisation:intakeField.fiances;
  const legacy=marriage?`,marriage_intake=CASE WHEN ${otherField}=? THEN ${otherField} ELSE NULL END`:"";
  const ceremony="EXISTS(SELECT 1 FROM ceremony WHERE open=1 AND day>=?)";
  const day=today();
  const updated=await execute(db,`UPDATE settings SET ${field}=?${legacy}
    WHERE id=1 AND ${field} IS ?
    AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE ${eligible}))
    ${marriage?"":`AND (? IS NULL OR ${ceremony})`}
    RETURNING id`,recipient,...(marriage?[recipient]:[]),expectedRecipient,recipient,recipient,
    ...(marriage?[]:[recipient,day])).first();
  if(updated)return updated;
  if(recipient&&!await select(db,`SELECT id FROM member WHERE ${eligible}`,recipient)){
    throw invalid(marriage?"Le référent doit pouvoir consigner les décisions pastorales.":"Sélectionnez un membre de l’équipe.");
  }
  if(recipient&&!marriage&&!await select(db,`SELECT 1 WHERE ${ceremony}`,day)){
    throw conflict("Ouvrez les inscriptions d’une cérémonie à venir avant d’ouvrir ce formulaire.");
  }
  throw conflict("Le réglage de ce formulaire a changé. Actualisez la page, puis réessayez.");
}
const displayName=z.string().trim().max(120,"Le nom d’affichage est trop long.");
const collaboratorSchema=z.strictObject({
  name:displayName.optional(),
  email:z.string().trim().toLowerCase().pipe(z.email("Vérifiez l’adresse e-mail.").max(254)),
  password:z.string().min(passwordMinLength,`Utilisez au moins ${passwordMinLength} caractères.`)
    .max(passwordMaxLength,`Utilisez au maximum ${passwordMaxLength} caractères.`),
});

async function createCollaborator(db:Database,input:Record<string,unknown>){
  const {name,email,password}=collaboratorSchema.parse(input);
  const userId=crypto.randomUUID(),accountId=crypto.randomUUID(),now=Date.now();
  const passwordHash=await hashPassword(password);
  const [user]=await db.batch([
    execute(db,`INSERT INTO "user"(id,name,email,emailVerified,createdAt,updatedAt)
      SELECT ?,?,?,0,?,? WHERE NOT EXISTS(SELECT 1 FROM "user" WHERE lower(email)=?)
      AND NOT EXISTS(SELECT 1 FROM member WHERE lower(email)=?)`,userId,name||email.split("@")[0],email,now,now,email,email),
    execute(db,`INSERT INTO account(id,userId,accountId,providerId,password,createdAt,updatedAt)
      SELECT ?,id,id,'credential',?,?,? FROM "user" WHERE id=?`,accountId,passwordHash,now,now,userId),
    execute(db,`INSERT INTO member(email,name)
      SELECT email,name FROM "user" WHERE id=?`,userId),
  ]);
  if(!user.meta.changes)throw conflict("Cette adresse e-mail est déjà utilisée dans l’équipe.");
}

export async function teamUpdate(db:Database,m:Member,userId:string,op:string,input:Record<string,unknown>){
  if(op==="nom"){
    const {name}=z.strictObject({name:displayName.min(1,"Saisissez votre nom d’affichage.")}).parse(input);
    const [,member]=await db.batch([
      execute(db,`UPDATE "user" SET name=?,updatedAt=? WHERE id=?
        AND EXISTS(SELECT 1 FROM member WHERE id=? AND email=lower("user".email))`,name,Date.now(),userId,m.id),
      execute(db,"UPDATE member SET name=? WHERE id=? AND changes()=1",name,m.id),
    ]);
    if(!member.meta.changes)throw conflict("Rechargez votre compte avant de modifier votre nom.");
    return;
  }
  if(op==="compte"){
    if(!m.director)throw forbidden();
    return createCollaborator(db,input);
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
    if(!await select(db,"SELECT id FROM member WHERE id=?",data.target)) throw invalid("Sélectionnez un membre de l’équipe.");
    const assignments=new Map(data.assignments.map(a=>[a.pole,a.role]));
    return db.batch([
      execute(db,"DELETE FROM assignment WHERE member_id=?",data.target),
      ...[...assignments].map(([pole,role])=>execute(db,"INSERT INTO assignment VALUES(?,?,?)",data.target,pole,role)),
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
  if(op==="habilitation"){
    const {target,pastoral}=z.strictObject({target:personId,pastoral:z.boolean()}).parse(input);
    const updated=await execute(db,`UPDATE member SET pastoral=? WHERE id=? AND director=0
      AND (?=1 OR NOT EXISTS(SELECT 1 FROM settings WHERE id=1 AND ? IN (fiances_intake,regularisation_intake)))
      RETURNING id`,+pastoral,target,+pastoral,target).first();
    if(updated)return updated;
    if(!await select(db,"SELECT id FROM member WHERE id=? AND director=0",target))
      throw invalid("Sélectionnez un collaborateur de l’équipe.");
    throw conflict("Changez de référent ou fermez chaque formulaire mariage confié à cette personne avant de retirer son habilitation.");
  }
  if(op==="delegation"){
    const {deputy,delegate}=z.object({deputy:personId.nullable(),delegate:z.boolean()}).parse(input);
    if(deputy&&!await select(db,"SELECT id FROM member WHERE id=? AND director=0",deputy)) throw invalid("Sélectionnez un adjoint.");
    return db.batch([
      execute(db,"UPDATE member SET deputy=CASE WHEN id=? THEN 1 ELSE 0 END WHERE deputy=1 OR id=?",deputy,deputy),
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
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND pastoral=1))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=? AND pastoral=1))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM member WHERE id=?))
      RETURNING id`,fiances,regularisation,children,shared,fiances,fiances,regularisation,regularisation,children,children).first();
    if(updated)return updated;
    if(fiances&&!await select(db,"SELECT id FROM member WHERE id=? AND pastoral=1",fiances)) throw invalid("Le référent EP1MR doit pouvoir consigner les décisions pastorales.");
    if(regularisation&&!await select(db,"SELECT id FROM member WHERE id=? AND pastoral=1",regularisation)) throw invalid("Le référent EP1MT doit pouvoir consigner les décisions pastorales.");
    if(children&&!await select(db,"SELECT id FROM member WHERE id=?",children)) throw invalid("Sélectionnez un référent de présentation.");
    throw conflict("Rechargez les paramètres avant de choisir les référents.");
  }
  throw forbidden();
}
