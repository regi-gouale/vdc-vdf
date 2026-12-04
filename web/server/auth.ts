import {betterAuth} from "better-auth/minimal";
import {APIError,createAuthMiddleware} from "better-auth/api";
import {drizzleAdapter} from "better-auth/adapters/drizzle";
import {drizzle} from "drizzle-orm/d1";
import type {D1Database} from "@cloudflare/workers-types";
import * as schema from "../db/auth-schema.mjs";
import {passwordMaxLength,passwordMinLength} from "../lib/account-password.ts";
import type {Database} from "./d1.ts";
import {select} from "./lib.ts";

export function authentication(db:Database,origin:string,secret:string,ipHeader:string){
  const secure=origin.startsWith("https://");
  // The D1 driver only needs prepare and batch for the Better Auth adapter.
  const orm=drizzle(db as D1Database);
  return betterAuth({
    secret,baseURL:origin,trustedOrigins:[origin],
    database:drizzleAdapter(orm,{provider:"sqlite",schema,transaction:false}),
    emailAndPassword:{enabled:true,disableSignUp:true,minPasswordLength:passwordMinLength,maxPasswordLength:passwordMaxLength},
    hooks:{
      before:createAuthMiddleware(async ctx=>{
        if(ctx.path==="/change-password")return {context:{body:{...ctx.body,revokeOtherSessions:true}}};
      }),
    },
    databaseHooks:{session:{create:{before:async session=>{
      const removed=await select(db,`SELECT 1 FROM "user" u JOIN member m ON m.email=lower(u.email)
        WHERE u.id=? AND m.removed_at IS NOT NULL`,session.userId);
      if(removed)throw new APIError("UNAUTHORIZED",{message:"Adresse e-mail ou mot de passe incorrect."});
    }}}},
    session:{expiresIn:8*60*60,updateAge:60*60},
    rateLimit:{enabled:secure,storage:"database"},
    advanced:{useSecureCookies:secure,ipAddress:{ipAddressHeaders:[ipHeader]}},
    logger:{level:"error",log(){console.error('{"event":"vdc_auth_error"}');}},
    telemetry:{enabled:false},
  });
}
