import {timingSafeEqual} from "node:crypto";
import {dispatchRegistrationMail} from "@/server/registration-mail";
import {mailConfiguration} from "@/server/usesend";
import {getRuntime} from "@/server/runtime";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function POST(request:Request){
  const secret=process.env.VDC_MAIL_RETRY_SECRET;
  const supplied=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from(`Bearer ${secret}`);
  if(!secret||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){
    return new Response(null,{status:404});
  }
  const config=await getRuntime();
  if(!config||!mailConfiguration())return new Response(null,{status:503});
  await dispatchRegistrationMail(config.db,config.origin);
  return new Response(null,{status:204});
}
