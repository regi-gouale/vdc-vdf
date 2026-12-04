import {tz} from "@date-fns/tz";
import {addDays,addYears,format,getDaysInMonth,getMinutes,isValid,parseISO,set,setDate,subHours} from "date-fns";
import {fr} from "date-fns/locale/fr";
import type {Birthday} from "./types.ts";

const paris=tz("Europe/Paris");
const utc=tz("UTC");
const dayPattern="yyyy-MM-dd";

export function today(now=Date.now()){
  return format(now,dayPattern,{in:paris});
}

export const fullDatePattern="EEEE d MMMM yyyy";

export function dateFr(value:string|null|undefined,pattern=fullDatePattern){
  const date=value?parseISO(value,{in:utc}):null;
  return date&&isValid(date)?format(date,pattern,{locale:fr}):"À confirmer";
}

export function parseTimestamp(value:string){
  const date=parseISO(value,{in:utc});
  return isValid(date)?date:null;
}

export function dateTimeFr(date:Date|null,pattern=fullDatePattern+" 'à' HH:mm"){
  return date?format(date,pattern,{in:paris,locale:fr}):"À confirmer";
}

export function timeFr(clock:string|null,hoursBefore=0){
  if(!clock)return "";
  const date=subHours(parseISO("2000-01-01T"+clock,{in:utc}),hoursBefore);
  return isValid(date)?format(date,getMinutes(date)?"HH 'h' mm":"HH 'h'"):"";
}

export type SharedBirthday={name:string;birth_day:number;birth_month:number};

function birthdayInYear(date:Date,day:number,month:number){
  const firstOfMonth=set(date,{month:month-1,date:1});
  return setDate(firstOfMonth,Math.min(day,getDaysInMonth(firstOfMonth)));
}

export function upcomingBirthdays(people:SharedBirthday[],day=today()):Birthday[]{
  const current=parseISO(day,{in:utc});
  const limit=addDays(current,30);
  const nextYear=addYears(current,1);
  return people.flatMap(({name,birth_day,birth_month})=>{
    const thisYear=birthdayInYear(current,birth_day,birth_month);
    const date=thisYear>=current?thisYear:birthdayInYear(nextYear,birth_day,birth_month);
    return date<limit?[{name,date:format(date,dayPattern)}]:[];
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,"fr"));
}
