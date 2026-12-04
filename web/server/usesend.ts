import {z} from "zod";

const configuration=z.object({from:z.email(),token:z.string().min(1)});
const receipt=z.object({emailId:z.string().min(1)});
type MailMessage={to:string;subject:string;text:string;html?:string;replyTo?:string};

export function mailConfiguration(){
  return configuration.safeParse({
    from:process.env.VDC_MAIL_FROM,
    token:process.env.VDC_USESEND_API_KEY,
  }).data;
}

export function sendUseSend(config:z.infer<typeof configuration>,key:string,message:MailMessage){
  return fetch("https://app.usesend.com/api/v1/emails",{
    method:"POST",
    redirect:"manual",
    headers:{
      Authorization:`Bearer ${config.token}`,
      "Content-Type":"application/json",
      "Idempotency-Key":key,
    },
    body:JSON.stringify({from:`Équipe VDC/VDF <${config.from}>`,...message}),
    signal:AbortSignal.timeout(8_000),
  });
}

export async function verifyUseSendReceipt(response:Response){
  receipt.parse(await response.json());
}
