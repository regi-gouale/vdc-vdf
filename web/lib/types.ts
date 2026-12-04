import type {Flow} from "./marriage-flow";
import type {Kind} from "./domain";

export interface Member {
  id:number; name:string; director:number; deputy:number; pastoral:number;
  birth_day:number|null; birth_month:number|null; show_birthday:number;
}
export interface Person { id:number; name:string; director:number; deputy:number; pastoral:number }
export interface TeamPerson extends Person { permissions?:import("./workspace-access").Permission[]; photo_version:string|null; email?:string }
export interface Ceremony { id:string; day:string; place:string; open:number }
export interface Settings {
  delegate:number; fiances_intake:number|null; regularisation_intake:number|null; child_intake:number|null;
}
export interface Birthday {name:string; date:string}
export interface InterviewNote {
  id:string; body:string; created_at:string|null; updated_at:string|null;
}
export interface DossierRow {
  original_title?:string|null; address_number?:number|null;
  formation?:string|null; decision?:string; marriage_checks?:string; marriage_status?:string; marriage_previous?:string|null;
  id:string; kind:Kind; title:string; ref:number; ref_name:string; stage:number; revision:number;
  action:string; due:string|null; birth:string|null; event_id:string|null; event_day:string|null;
  blessing_day:string|null; participation:string; photo:string; certificate:string; presence:string;
}
export interface CaseDetail extends DossierRow {
  marriage_organisation?:string; marriage_flow?:Flow;
  coach:string; answers:Record<string,string>; note?:string; decision:string; decision_date:string|null;
  notes?:InterviewNote[];
  blessing_time:string|null; blessing_place:string|null; date_confirmed_on:string|null; event_place:string|null;
  known:string; editable:boolean; canCheckDay:boolean; pastoral:boolean; followers:Person[];
  checked:Record<string,{name:string;checked_at:string}>;
  history:{label:string; name:string|null; created_at:string}[];
  speakers:{moderator:string;preacher:string}|null;
}
