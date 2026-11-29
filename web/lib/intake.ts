import type {Kind} from "./domain.ts";

export const intakeField={
  fiances:"fiances_intake",
  regularisation:"regularisation_intake",
  enfants:"child_intake",
} as const satisfies Record<Kind,string>;

export function acceptsApplications(kind:Kind,recipient:number|null|undefined,hasPublicCeremony:boolean){
  return !!recipient&&(kind!=="enfants"||hasPublicCeremony);
}
