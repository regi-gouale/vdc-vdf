import {hashPassword} from "better-auth/crypto";
import {z} from "zod";
import {passwordMaxLength,passwordMinLength} from "../lib/account-password.ts";
import type {Database} from "./d1.ts";
import {conflict,execute} from "./lib.ts";

export const displayName=z.string().trim().max(120,"Le nom d’affichage est trop long.");
export const accountEmail=z.string().trim().toLowerCase().pipe(z.email("Vérifiez l’adresse e-mail.").max(254));
export const accountPassword=z.string().min(passwordMinLength,`Utilisez au moins ${passwordMinLength} caractères.`)
  .max(passwordMaxLength,`Utilisez au maximum ${passwordMaxLength} caractères.`);

export const accountDoesNotExist=`NOT EXISTS(SELECT 1 FROM "user" WHERE lower(email)=?)
  AND NOT EXISTS(SELECT 1 FROM member WHERE lower(email)=?)`;

export function invitationUnavailable(){
  return conflict("Ce lien est invalide, a expiré ou a déjà été utilisé. Demandez une nouvelle invitation à l’équipe.");
}

export async function createCollaborator(db:Database,{name,email,password,invitation}:{
  name?:string;email:string;password:string;invitation?:string;
}){
  const userId=crypto.randomUUID(),accountId=crypto.randomUUID(),now=Date.now();
  const passwordHash=await hashPassword(password);
  const invitationGuard=invitation
    ?" AND EXISTS(SELECT 1 FROM team_invitation WHERE id=? AND email=? AND expires_at>unixepoch())":"";
  const statements=[
    execute(db,`INSERT INTO "user"(id,name,email,emailVerified,createdAt,updatedAt)
      SELECT ?,?,?,?,?,? WHERE ${accountDoesNotExist}${invitationGuard}`,
      userId,name||email.split("@")[0],email,Number(!!invitation),now,now,email,email,...(invitation?[invitation,email]:[])),
    execute(db,`INSERT INTO account(id,userId,accountId,providerId,password,createdAt,updatedAt)
      SELECT ?,id,id,'credential',?,?,? FROM "user" WHERE id=?`,accountId,passwordHash,now,now,userId),
    execute(db,`INSERT INTO member(email,name)
      SELECT email,name FROM "user" WHERE id=?`,userId),
  ];
  if(invitation)statements.push(execute(db,`DELETE FROM team_invitation WHERE id=?
    AND EXISTS(SELECT 1 FROM "user" WHERE id=?)`,invitation,userId));
  const [user]=await db.batch(statements);
  if(!user.meta.changes)throw invitation?invitationUnavailable():conflict("Cette adresse e-mail est déjà utilisée dans l’équipe.");
}
