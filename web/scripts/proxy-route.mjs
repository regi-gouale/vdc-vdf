import {mkdirSync,rmSync,writeFileSync} from "node:fs";
const path="app/api/[...path]";
mkdirSync(path,{recursive:true});
if(process.argv.includes("--vercel")){
  writeFileSync(path+"/route.ts",`import {proxy} from "@/lib/gateway";
async function handle(request:Request,{params}:{params:Promise<{path:string[]}>}){
  return proxy(request,(await params).path);
}
export {handle as GET,handle as POST};
`);
}else{
  rmSync(path+"/route.ts",{force:true});
}
