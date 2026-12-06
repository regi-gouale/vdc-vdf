import {z} from "zod";
import {ageAt,isoDay,today} from "./domain.ts";

export const directoryPath="/repertoire-couples/";
export const directoryApi="/repertoire-couples";
export const directoryPageSize=25;
export const maxImportRows=1000;
export const maxNameLength=100;

const name=z.string().trim().min(1,"Ce prénom ou ce nom est obligatoire.")
  .max(maxNameLength,`Saisissez au maximum ${maxNameLength} caractères par nom ou prénom.`)
  .refine(value=>!/[\x00-\x1f\x7f]/.test(value),"Ce nom ou ce prénom contient un caractère non valide.");
const coupleSchema=z.strictObject({
  familyName:name,husband:name,wife:name,
  children:z.array(name).max(30,"Saisissez au maximum 30 prénoms d’enfants."),
  marriageDay:isoDay.nullable(),
});

export function coupleSchemaToday(){
  const current=today();
  const marriageDay=isoDay.refine(day=>day>="0001-01-01"&&day<=current,"La date de mariage doit être passée ou égale à aujourd’hui.");
  return coupleSchema.extend({marriageDay:marriageDay.nullable()});
}

export type CoupleInput=z.infer<typeof coupleSchema>;
export type DirectoryCouple=CoupleInput&{id:string;revision:number};
export type DirectoryPage={couples:DirectoryCouple[];total:number};
export type ImportRow={line:number;couple:CoupleInput};
export type ImportResult={inserted:number;duplicateRows:number[]};

export function foldName(value:string){
  return value.normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase("fr").trim().replace(/\s+/g," ");
}

export function splitChildren(value:string){
  return value.split(/[;,\r\n]+/).map(child=>child.trim()).filter(Boolean);
}

export function marriageYears(day:string,current=today()){
  return Math.floor(ageAt(day,current).months/12);
}

export type CoachFeedback={id:string;day:string;body:string;next_action:string;author:string;coach:string};
export type CoachedCouple=DirectoryCouple & {coach:string;lastDay:string|null;nextAction:string|null};
