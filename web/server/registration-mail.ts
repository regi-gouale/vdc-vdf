import {z} from "zod";
import {programs,type Kind} from "../lib/domain.ts";
import type {Database} from "./d1.ts";
import {all,execute} from "./lib.ts";

const configuration = z.object({
  from: z.email(),
  token: z.string().min(1),
});
const receipt = z.object({emailId:z.string().min(1)});
type Mail = {dossier_id:string; audience:"applicant"|"referrer"; recipient:string; attempts:number; kind:Kind};

export function mailConfiguration(){
  return configuration.safeParse({
    from:process.env.VDC_MAIL_FROM,
    token:process.env.VDC_USESEND_API_KEY,
  }).data;
}

export function registrationMessage(audience:Mail["audience"],kind:Kind,origin:string,dossierId:string){
  const program=programs[kind];
  if(audience==="applicant"){
    return {
      subject:"VDC/VDF — Inscription reçue",
      text:`Bonjour,\n\nNous avons bien reçu votre demande d’inscription pour le parcours « ${program} ». L’équipe VDC/VDF vous recontactera au sujet des prochaines étapes.\n\nL’équipe VDC/VDF — ICC Lyon`,
    };
  }
  const link=new URL("/dossiers/",origin);
  link.searchParams.set("id",dossierId);
  return {
    subject:"VDC/VDF — Nouvelle inscription à traiter",
    text:`Bonjour,\n\nUne nouvelle inscription pour le parcours « ${program} » vous a été attribuée. Vous pouvez la consulter dans votre espace équipe.\n\n${link.href}\n\nL’équipe VDC/VDF — ICC Lyon`,
  };
}

export async function dispatchRegistrationMail(db:Database,origin:string,dossierId?:string){
  const config=mailConfiguration();
  if(!config)return;
  const claim=crypto.randomUUID();
  const scope=dossierId?" AND dossier_id=?":"";
  const claimed=await all<Omit<Mail,"kind">>(db,`UPDATE registration_mail
    SET claim=?, available_at=unixepoch()+120, attempts=attempts+1
    WHERE (dossier_id,audience) IN (
      SELECT dossier_id,audience FROM registration_mail
      WHERE failed=0 AND available_at<=unixepoch()${scope}
      ORDER BY available_at LIMIT 10
    ) RETURNING dossier_id,audience,recipient,attempts`,claim,...(dossierId?[dossierId]:[]));

  await Promise.all(claimed.map(async item=>{
    let accepted=false;
    let retry=true;
    try{
      const dossier=await db.prepare("SELECT kind FROM dossier WHERE id=?").bind(item.dossier_id).first<{kind:Kind}>();
      if(!dossier)return;
      const message=registrationMessage(item.audience,dossier.kind,origin,item.dossier_id);
      const html=message.text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").split("\n\n").map(p=>`<p>${p}</p>`).join("");
      const response=await fetch("https://app.usesend.com/api/v1/emails",{
        method:"POST",
        redirect:"manual",
        headers:{Authorization:`Bearer ${config.token}`,"Content-Type":"application/json",
          "Idempotency-Key":`vdc-registration-${item.dossier_id}-${item.audience}`},
        body:JSON.stringify({from:`Équipe VDC/VDF <${config.from}>`,to:item.recipient,...message,html,replyTo:"mariage.icclyon@gmail.com"}),
        signal:AbortSignal.timeout(8_000),
      });
      if(response.ok){
        receipt.parse(await response.json());
        accepted=true;
        retry=false;
      }else{
        retry=response.status===429||response.status>=500;
        if(response.status===409){
          const conflict=await response.json().catch(()=>null);
          retry=conflict?.code!=="NOT_UNIQUE";
        }
      }
    }catch{
      // The provider may have accepted the message before a timeout or transport failure.
    }

    if(accepted){
      await execute(db,"DELETE FROM registration_mail WHERE dossier_id=? AND audience=? AND claim=?",item.dossier_id,item.audience,claim).run();
      return;
    }
    const failed=!retry||item.attempts>=6;
    await execute(db,`UPDATE registration_mail SET available_at=unixepoch()+?,failed=?,claim=NULL
      WHERE dossier_id=? AND audience=? AND claim=?`,60*2**item.attempts,Number(failed),item.dossier_id,item.audience,claim).run();
    console.error(JSON.stringify({event:"vdc_registration_mail_failed",audience:item.audience,attempt:item.attempts,final:failed}));
  }));
}
