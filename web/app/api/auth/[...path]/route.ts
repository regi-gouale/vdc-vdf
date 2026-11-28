import {toNextJsHandler} from "better-auth/next-js";
import {permitted} from "@/server/routes";
import {getRuntime} from "@/server/runtime";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const failure=(status:number,error:string)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
async function handle(request:Request,{params}:{params:Promise<{path:string[]}>}){
  if(!permitted("auth/"+(await params).path.join("/"),request.method))
    return failure(404,"Cette route est indisponible.");
  try{
    const config=await getRuntime();
    if(!config)return failure(503,"Configuration du service incomplète.");
    if(request.method==="POST"&&request.headers.get("origin")!==config.origin)
      return failure(403,"Origine de la demande invalide.");
    const handler=toNextJsHandler(config.auth);
    const response=await (request.method==="POST"?handler.POST:handler.GET)(request);
    response.headers.set("Cache-Control","no-store");
    return response;
  }catch{
    return failure(500,"Le service a rencontré une erreur.");
  }
}

export {handle as GET,handle as POST};
