const authRoutes=new Map([["auth/sign-in/email","POST"],["auth/sign-out","POST"],["auth/get-session","GET"],["auth/change-password","POST"]]);
const applicationKinds="(?:fiances|regularisation|enfants)";
const caseId="[a-zA-Z0-9-]{1,64}";
const actions="(?:organisation|suivi|note|notes|contact|equipe|avancer|decider|date|informer|intervenants|enfant|presence|check)";
const isRoute=(pattern:string,route:string)=>new RegExp("^"+pattern+"$").test(route);
export function permitted(route:string,method:string) {
  if(authRoutes.has(route))return authRoutes.get(route)===method;
  if(isRoute("vdc/mariage/"+applicationKinds,route)&&!route.endsWith("/enfants"))return method==="GET"||method==="POST";
  if(isRoute(`vdc/mariage/dossier/${caseId}`,route))return method==="POST";
  if(route==="vdc/mariage/session")return method==="GET"||method==="POST";
  if(route==="vdc/invitation")return method==="POST";
  if(route==="health"||route==="vdc/espace")return method==="GET";
  if(route==="vdc/repertoire-couples/coachs")return method==="POST";
  if(route==="vdc/repertoire-couples/suivi")return method==="GET";
  if(isRoute("vdc/repertoire-couples/suivi/[0-9a-f-]{36}",route))return method==="GET"||method==="POST";
  if(route==="vdc/repertoire-couples")return method==="GET"||method==="POST";
  if(isRoute("vdc/repertoire-couples/(?:import|[0-9a-f-]{36})",route))return method==="POST";
  if(isRoute(`vdc/inscriptions/${applicationKinds}`,route))return method==="GET"||method==="POST";
  if(isRoute(`vdc/inscription-interne/${applicationKinds}`,route))return method==="POST";
  if(isRoute(`vdc/dossiers/${caseId}`,route))return method==="GET";
  if(isRoute(`vdc/dossiers/${caseId}/${actions}`,route))return method==="POST";
  if(isRoute("vdc/equipe/photo/[1-9][0-9]{0,14}",route))return method==="GET";
  return method==="POST"&&isRoute("vdc/equipe/(?:permissions|anniversaire|organigramme|delegation|reception|ceremonie|photo|compte|inviter|retirer|habilitation|nom)",route);
}
