const workspacePaths=new Set(["/admin-com/","/departement/","/ma-photo/","/","/couples/","/repertoire-couples/","/dossiers/","/jour-j/","/enfants/","/formulaires/","/equipe/","/parametres/"]);

export function returnPath(value:string|null){
  if(!value?.startsWith("/")||value.startsWith("//")||value.includes("\\"))return "/";
  const url=new URL(value,"https://workspace.invalid");
  const pathname=url.pathname.endsWith("/")?url.pathname:url.pathname+"/";
  return url.origin==="https://workspace.invalid"&&(workspacePaths.has(pathname)||/^\/dossiers\/[a-z0-9-]+-\d+\/$/.test(pathname))?pathname+url.search:"/";
}
