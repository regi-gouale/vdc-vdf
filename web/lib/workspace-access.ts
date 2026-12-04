export const sections = {
  couples: {label:"Mariage", pole:"Mariage"},
  "repertoire-couples": {label:"Vie de couple", pole:"Vie de couple"},
  formulaires: {label:"Admin et Com", pole:"Admin & communication"},
  enfants: {label:"Evènements", pole:"Événements"},
  equipe: {label:"Vie du département", pole:"Vie du département"},
} as const;
export type Section = keyof typeof sections;
export function memberSections(director:number, poles:string[]):Section[]{
  return (Object.keys(sections) as Section[]).filter(key=>director || poles.includes(sections[key].pole));
}
export function caseSection(kind:string):Section{
  return kind==="enfants"?"enfants":"couples";
}
