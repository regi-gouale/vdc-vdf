import {z} from "zod";
import data from "./workflows.json" with {type: "json"};

export const kinds = ["fiances", "regularisation", "enfants"] as const;
export const kindSchema = z.enum(kinds);
export type Kind = z.infer<typeof kindSchema>;
export type CoupleKind = Exclude<Kind,"enfants">;
export type Field = [key:string, label:string, input:string, required:boolean, choices:string[], detailLabel?:string];
export const durationUnits=["jours","mois","années"] as const;
const durationAnswer=z.object({amount:z.number().int().nonnegative(),unit:z.enum(durationUnits)})
  .transform(({amount,unit})=>`${amount} ${amount===1?(unit==="années"?"année":unit==="jours"?"jour":unit):unit}`);
export const isYesNo=(type:string)=>type==="yes-no"||type==="yes-no-duration"||type==="yes-no-text";
export const programs = data.PROGRAMS;
export const stages = data.STAGES;
export const tasks = data.TASKS;
export const poles = data.POLES;
export const roles = data.ROLES;
export const childProgress: Record<string,string> = data.CHILD_PROGRESS;
export const notice = data.NOTICE;
export const decisions = {approved:"Parcours validé",more:"Complément demandé",waiting:"En attente de décision"};
export const canEditCase=(member:{id:number;director:number},referent:number)=>!!member.director||member.id===referent;
export const childOptions = {
  participation:["waiting","confirmed"],photo:["none","received","sent"],
  certificate:["draft","ready","given"],presence:["unmarked","present","absent"],
} as const;
export const clean = (max:number) => z.string().trim().max(max);
export const required = (max:number) => clean(max).min(1,"Champ requis.");
export const isoDay = z.iso.date("Vérifiez la date renseignée.");
export const optionalDay = z.union([isoDay,z.literal("")]).optional();
export const id = z.string().min(1).max(64).regex(/^[a-zA-Z0-9-]+$/);
export const fieldsFor = (kind:Kind):Field[] => {
  const result = kind === "enfants" ? data.CHILD_FIELDS : data.MARRIAGE_FIELDS[kind];
  return result.map(([key,label,input,required,choices,detailLabel])=>[
    String(key),String(label),String(input),Boolean(required),Array.isArray(choices)?choices:[],
    typeof detailLabel==="string"?detailLabel:undefined,
  ]);
};
export function readAnswers(kind:Kind, input:unknown) {
  const fields = fieldsFor(kind);
  const shape = Object.fromEntries(fields.map(([name,label,type,needs,choices])=>{
    const legacy = type==="email" ? z.email("Vérifiez votre adresse e-mail.").max(254)
      : clean(type==="textarea"||type==="yes-no-text"?1200:254)
        .refine(value=>!choices.length||choices.includes(value), "Choisissez une valeur proposée.");
    let base:z.ZodType<string>=legacy;
    if(type==="duration")base=z.union([durationAnswer,legacy]);
    if(isYesNo(type)){
      const answer=z.enum(["Oui","Non"]);
      const detail=type==="yes-no-duration"?z.union([durationAnswer,clean(254)]):clean(1200);
      const structured=type==="yes-no"?z.object({answer}).transform(value=>value.answer)
        :z.object({answer,detail:detail.optional()}).transform(({answer,detail})=>
          answer==="Oui"&&detail?`${answer} · ${detail}`:answer);
      base=z.union([structured,legacy]);
    }
    return [name,needs ? base.refine(Boolean,`Renseignez « ${label} ».`) : base.optional().or(z.literal(""))];
  }));
  return z.object(shape).parse(input);
}
export function today() {
  const values = new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const value = (part:string)=>values.find(item=>item.type===part)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
export function dateFr(value:string|null|undefined) {
  if (!value) return "À confirmer";
  return new Intl.DateTimeFormat("fr-FR",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"}).format(new Date(value+"T12:00:00Z"));
}
export function ageAt(birth:string, event:string) {
  const [bY,bM,bD] = birth.split("-").map(Number), [eY,eM,eD] = event.split("-").map(Number);
  const months = (eY-bY)*12+(eM-bM)-Number(eD<Math.min(bD,new Date(Date.UTC(eY,eM,0)).getUTCDate()));
  return {months, check:months>=24,label:months>=24?`${Math.floor(months/12)} ans`:`${months} mois`};
}
export function timeFr(clock:string|null) {
  return clock?.replace(":"," h ").replace(/ 00$/,"") ?? "";
}
