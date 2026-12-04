import {z} from "zod";
import type {Database} from "./d1.ts";
import type {Member} from "../lib/types.ts";
import {execute,forbidden,invalid,select} from "./lib.ts";

const removalSchema=z.strictObject({target:z.number().int().positive()});

export async function removeTeamMember(db:Database,actor:Member,input:unknown){
  if(!actor.director)throw forbidden();
  const {target}=removalSchema.parse(input);
  const person=await select<{director:number;email:string}>(db,"SELECT director,email FROM member WHERE id=?",target);
  if(!person)throw invalid("Sélectionnez un membre de l’équipe.");
  if(person.director)throw forbidden();

  // Keep the member row for historical author and attendance references.
  await db.batch([
    execute(db,`UPDATE member SET removed_at=CURRENT_TIMESTAMP,deputy=0,pastoral=0,show_birthday=0
      WHERE id=? AND removed_at IS NULL`,target),
    execute(db,`DELETE FROM session WHERE userId IN (SELECT id FROM "user" WHERE lower(email)=?)`,person.email.toLowerCase()),
    execute(db,`INSERT INTO activity(dossier_id,actor,label)
      SELECT id,?,'Dossier repris par le responsable après retrait du référent' FROM dossier WHERE ref=?`,actor.id,target),
    execute(db,"UPDATE dossier SET ref=?,revision=revision+1 WHERE ref=?",actor.id,target),
    execute(db,"DELETE FROM follower WHERE member_id=?",target),
    execute(db,"DELETE FROM assignment WHERE member_id=?",target),
    execute(db,`UPDATE settings SET
      delegate=CASE WHEN EXISTS(SELECT 1 FROM member WHERE deputy=1 AND removed_at IS NULL) THEN delegate ELSE 0 END,
      fiances_intake=CASE WHEN fiances_intake=? THEN ? ELSE fiances_intake END,
      regularisation_intake=CASE WHEN regularisation_intake=? THEN ? ELSE regularisation_intake END,
      child_intake=CASE WHEN child_intake=? THEN ? ELSE child_intake END,
      marriage_intake=CASE WHEN marriage_intake=? THEN ? ELSE marriage_intake END
      WHERE id=1`,target,actor.id,target,actor.id,target,actor.id,target,actor.id),
    execute(db,`UPDATE registration_mail SET recipient=(SELECT email FROM member WHERE id=?)
      WHERE audience='referrer' AND lower(recipient)=?`,actor.id,person.email.toLowerCase()),
  ]);
}
