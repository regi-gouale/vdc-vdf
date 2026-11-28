import {writeFileSync} from "node:fs";
import {z} from "zod";

const env=z.object({
  VDC_WORKER_NAME:z.string().regex(/^[a-z][a-z0-9-]{1,60}$/),
  VDC_D1_DATABASE:z.string().regex(/^[a-z][a-z0-9-]{1,60}$/),
  VDC_D1_ID:z.uuid().refine(id=>!id.startsWith("00000000-"),"Utilisez une base de production dédiée."),
  VDC_APP_ORIGIN:z.url().refine(value=>value.startsWith("https://")&&new URL(value).origin===value),
}).parse(process.env);

writeFileSync("wrangler.production.json",JSON.stringify({
  name:env.VDC_WORKER_NAME,main:"worker/index.ts",
  compatibility_date:"2026-11-28",compatibility_flags:["nodejs_compat"],
  workers_dev:true,preview_urls:false,
  observability:{enabled:true,traces:{enabled:true}},
  secrets:{required:["BETTER_AUTH_SECRET","VDC_GATEWAY_SECRET"]},
  vars:{BETTER_AUTH_URL:env.VDC_APP_ORIGIN},
  d1_databases:[{binding:"DB",database_id:env.VDC_D1_ID,database_name:env.VDC_D1_DATABASE,migrations_dir:"migrations"}],
},null,2)+"\n");
