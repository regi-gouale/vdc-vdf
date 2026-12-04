import {createHmac,randomUUID,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {accountDoesNotExist,accountEmail,accountPassword,createCollaborator,invitationUnavailable} from "./accounts.ts";
import type {Database} from "./d1.ts";
import {HttpError,conflict,select} from "./lib.ts";
import {mailConfiguration,sendUseSend,verifyUseSendReceipt} from "./usesend.ts";

const durationHours=48;
const inviteSchema=z.strictObject({email:accountEmail});
const acceptSchema=z.strictObject({token:z.string().max(101),password:accountPassword});

function invitationSignature(secret:string,id:string){
  return createHmac("sha256",secret).update("vdc-team-invitation\0"+id).digest("hex");
}

export async function inviteMember(db:Database,origin:string,secret:string,input:unknown){
  const {email}=inviteSchema.parse(input);
  const config=mailConfiguration();
  if(!config)throw new HttpError(503,"L’envoi des invitations est indisponible.");
  const invitation=await select<{id:string}>(db,`INSERT INTO team_invitation(email,id,expires_at)
    SELECT ?,?,unixepoch()+? WHERE ${accountDoesNotExist}
    ON CONFLICT(email) DO UPDATE SET
      id=CASE WHEN expires_at<=unixepoch() THEN excluded.id ELSE id END,
      expires_at=CASE WHEN expires_at<=unixepoch() THEN excluded.expires_at ELSE expires_at END
    RETURNING id`,email,randomUUID(),durationHours*3600,email,email);
  if(!invitation)throw conflict("Cette adresse e-mail est déjà utilisée dans l’équipe.");

  const link=new URL("/invitation/",origin);
  // A fragment keeps the invitation credential out of HTTP request URLs.
  link.hash=invitation.id+"."+invitationSignature(secret,invitation.id);
  try{
    const response=await sendUseSend(config,`vdc-team-invitation-${randomUUID()}`,{
      to:email,
      subject:"Invitation à rejoindre l’équipe VDC/VDF",
      text:`Bonjour,\n\nVous êtes invité à rejoindre l’équipe VDC/VDF d’ICC Lyon. Ouvrez ce lien pour choisir votre mot de passe avant l’expiration de l’invitation.\n\n${link.href}\n\nSi vous avez reçu ce message par erreur, vous pouvez l’ignorer.\n\nL’équipe VDC/VDF — ICC Lyon`,
    });
    if(!response.ok)throw Error("useSend rejected invitation");
    await verifyUseSendReceipt(response);
  }catch{
    throw new HttpError(502,"L’invitation n’a pas pu être confirmée. Réessayez depuis la page Équipe.");
  }
}

export async function acceptInvitation(db:Database,secret:string,input:unknown){
  const {token,password}=acceptSchema.parse(input);
  const match=/^([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(token);
  if(!match)throw invitationUnavailable();
  const [,id,signature]=match;
  if(!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(invitationSignature(secret,id),"hex"))){
    throw invitationUnavailable();
  }
  const invitation=await select<{email:string}>(db,"SELECT email FROM team_invitation WHERE id=? AND expires_at>unixepoch()",id);
  if(!invitation)throw invitationUnavailable();
  await createCollaborator(db,{email:invitation.email,password,invitation:id});
  return {email:invitation.email};
}
