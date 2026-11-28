import {z} from "zod";

const authRoutes=new Map([["auth/sign-in/email","POST"],["auth/sign-out","POST"],["auth/get-session","GET"]]);
const applicationKinds="(?:fiances|regularisation|enfants)";
const caseId="[a-zA-Z0-9-]{1,64}";
const actions="(?:suivi|note|notes|contact|equipe|avancer|decider|date|informer|intervenants|enfant|presence|check)";
const isRoute=(pattern:string,route:string)=>new RegExp("^"+pattern+"$").test(route);
export function permitted(route:string,method:string) {
  if(authRoutes.has(route))return authRoutes.get(route)===method;
  if(route==="health"||route==="vdc/espace")return method==="GET";
  if(route==="vdc/repertoire-couples")return method==="GET"||method==="POST";
  if(isRoute("vdc/repertoire-couples/(?:import|[0-9a-f-]{36})",route))return method==="POST";
  if(isRoute(`vdc/inscriptions/${applicationKinds}`,route))return method==="GET"||method==="POST";
  if(isRoute(`vdc/inscription-interne/${applicationKinds}`,route))return method==="POST";
  if(isRoute(`vdc/dossiers/${caseId}`,route))return method==="GET";
  if(isRoute(`vdc/dossiers/${caseId}/${actions}`,route))return method==="POST";
  if(isRoute("vdc/equipe/photo/[1-9][0-9]{0,14}",route))return method==="GET";
  return method==="POST"&&isRoute("vdc/equipe/(?:anniversaire|organigramme|delegation|reception|ceremonie|photo)",route);
}
const config=z.object({api:z.url().refine(value=>new URL(value).protocol==="https:"),secret:z.string().min(32),origin:z.url().refine(value=>new URL(value).protocol==="https:")});
const fail=(message:string,status:number)=>Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
export async function proxy(request:Request,parts:string[]){
  const route=parts.join("/");
  if(!permitted(route,request.method))return fail("Cette route est indisponible.",404);
  const parsed=config.safeParse({api:process.env.VDC_API_ORIGIN,secret:process.env.VDC_GATEWAY_SECRET,origin:process.env.VDC_APP_ORIGIN});
  if(!parsed.success)return fail("Configuration du service incomplète.",503);
  const {api,secret,origin}=parsed.data;
  if(request.method==="POST"&&request.headers.get("origin")!==origin)return fail("Origine de la demande invalide.",403);
  const headers=new Headers({"x-vdc-gateway":secret});
  for(const key of ["cookie","content-type","origin","user-agent"]){
    const value=request.headers.get(key);
    if(value)headers.set(key,value);
  }
  const ip=request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
  if(ip)headers.set("x-vdc-client-ip",ip);
  try{
    const target=new URL("/api/"+route,new URL(api).origin);
    target.search=new URL(request.url).search;
    const options:RequestInit&{duplex?:"half"}={method:request.method,headers,cache:"no-store",redirect:"manual"};
    if(request.body){options.body=request.body;options.duplex="half";}
    const response=await fetch(target,options);
    const result=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    const type=response.headers.get("content-type");
    if(type)result.set("content-type",type);
    const resourcePolicy=response.headers.get("cross-origin-resource-policy");
    if(resourcePolicy)result.set("cross-origin-resource-policy",resourcePolicy);
    for(const cookie of response.headers.getSetCookie())result.append("set-cookie",cookie);
    return new Response(response.body,{status:response.status,headers:result});
  }catch{return fail("Service momentanément indisponible.",502);}
}
