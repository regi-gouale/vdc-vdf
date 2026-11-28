import {betterAuth} from "better-auth/minimal";
import {drizzleAdapter} from "better-auth/adapters/drizzle";
import {drizzle} from "drizzle-orm/d1";
import * as schema from "../db/auth-schema.mjs";
import type {D1Database} from "@cloudflare/workers-types";

export function authentication(db:D1Database, origin:string, secret:string, gateway:boolean) {
  const secure = origin.startsWith("https://");
  return betterAuth({
    secret, baseURL:origin, trustedOrigins:[origin],
    database:drizzleAdapter(drizzle(db),{provider:"sqlite",schema}),
    emailAndPassword:{enabled:true,disableSignUp:true,minPasswordLength:12},
    session:{expiresIn:8*60*60,updateAge:60*60},
    rateLimit:{enabled:secure,storage:"database"},
    advanced:{useSecureCookies:secure,ipAddress:{ipAddressHeaders:[gateway?"x-vdc-client-ip":"cf-connecting-ip"]}},
    telemetry:{enabled:false},
  });
}
