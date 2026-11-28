import {randomUUID} from "node:crypto";
import {hashPassword} from "better-auth/crypto";
import {z} from "zod";
import {databaseTarget,executeSql,insert,literal} from "./database.mjs";

const args=process.argv.slice(2);
const option=key=>args.includes(key)?args[args.indexOf(key)+1]:undefined;
const email=z.email().parse(option("--email")).toLowerCase();
const name=z.string().trim().min(1).max(120).parse(option("--nom"));
const password=z.string().min(12).max(128).parse(process.env.VDC_ACCOUNT_PASSWORD);
const target=databaseTarget(args);
const now=Date.now(),id=randomUUID();
const user=insert("user",{id,email,name,emailVerified:0,createdAt:now,updatedAt:now});
const account=insert("account",{id:randomUUID(),userId:id,accountId:id,providerId:"credential",password:await hashPassword(password),createdAt:now,updatedAt:now});
const member=insert("member",{email,name,director:+args.includes("--responsable"),pastoral:+args.includes("--decisions-pastorales")})
  .replace(/;$/," ON CONFLICT(email) DO NOTHING;");
executeSql([user,account,member].join("\n"),target);
