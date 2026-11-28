import {getRuntime} from "@/server/runtime";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(){
  let ready=false;
  try{
    const config=await getRuntime();
    if(config)ready=(await config.db.prepare("SELECT id FROM settings WHERE id=1").first<number>("id"))===1;
  }catch{}
  return Response.json({ready,release:process.env.VDC_RELEASE_SHA||process.env.VERCEL_GIT_COMMIT_SHA||"local"},{
    status:ready?200:503,headers:{"Cache-Control":"no-store"},
  });
}
