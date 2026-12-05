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

export const permissionLabels = {
  home:"Tableau de bord", couples:"Mariage", "repertoire-couples":"Vie de couple",
  formulaires:"Admin et Com", enfants:"Evènements", equipe:"Vie du département",
  formsShortcut:"Formulaires", teamShortcut:"Équipe", settingsShortcut:"Paramètres", photoShortcut:"Photo de profil",
} as const;
export type Permission = keyof typeof permissionLabels;
export const permissionKeys=Object.keys(permissionLabels) as Permission[];
export function effectivePermissions(director:number,poles:string[],stored:string|null):Permission[]{
  if(director)return permissionKeys;
  if(stored!==null){
    const selected:unknown=JSON.parse(stored);
    return permissionKeys.filter(key=>Array.isArray(selected)&&selected.includes(key));
  }
  const access=memberSections(0,poles);
  return ["home",...access,"settingsShortcut",...(access.includes("formulaires")?["formsShortcut" as const]:[]),
    ...(access.includes("equipe")?["teamShortcut" as const,"photoShortcut" as const]:[])];
}
