import {resolve} from "node:path";
import {z} from "zod";
import {RestD1,type Database} from "./d1.ts";
import {authentication} from "./auth.ts";
import localWrangler from "../wrangler.json";

const accountSchema=z.string().regex(/^[a-f0-9]{32}$/i);
const databaseSchema=z.uuid();
const secretSchema=z.string().min(32);
const originSchema=z.url().refine(value=>new URL(value).origin===value);
export const clientIpHeader="x-vercel-forwarded-for";

type Runtime={db:Database;auth:ReturnType<typeof authentication>;origin:string;secret:string};
let runtime:Promise<Runtime|null>|undefined;

async function configure():Promise<Runtime|null>{
  const origin=originSchema.safeParse(process.env.BETTER_AUTH_URL);
  const secret=secretSchema.safeParse(process.env.BETTER_AUTH_SECRET);
  if(!origin.success||!secret.success)return null;
  const local=process.env.VDC_D1_LOCAL==="1"&&process.env.VERCEL!=="1";
  let db:Database;
  if(local){
    if(!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin.data))return null;
    const {Miniflare,convertV4MiniflareOptions}=await import("miniflare");
    const store=process.env.VDC_D1_PERSIST??".wrangler/state";
    const emulator=new Miniflare(convertV4MiniflareOptions({
      modules:true,script:"",
      resourcePersistencePath:resolve(store,"v3"),
      d1Databases:{DB:localWrangler.d1_databases[0].database_id},
    }));
    db=await emulator.getD1Database("DB");
  }else{
    const account=accountSchema.safeParse(process.env.CLOUDFLARE_ACCOUNT_ID);
    const database=databaseSchema.safeParse(process.env.VDC_D1_ID);
    const token=secretSchema.safeParse(process.env.VDC_D1_API_TOKEN);
    if(!origin.data.startsWith("https://")||!account.success||!database.success||!token.success)return null;
    db=new RestD1(account.data,database.data,token.data);
  }
  return {db,auth:authentication(db,origin.data,secret.data,clientIpHeader),origin:origin.data,secret:secret.data};
}
export function getRuntime(){
  return runtime??=(configure().catch(error=>{runtime=undefined;throw error;}));
}
