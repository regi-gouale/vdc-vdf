import {writeFileSync} from "node:fs";
import {z} from "zod";

const env=z.object({
  VDC_D1_DATABASE:z.string().regex(/^[a-z][a-z0-9-]{1,60}$/),
  VDC_D1_ID:z.uuid().refine(id=>!id.startsWith("00000000-"),"Utilisez une base de production dédiée."),
}).parse(process.env);

writeFileSync("wrangler.production.json",JSON.stringify({
  name:"vdc-vdf-production",
  compatibility_date:"2026-11-28",
  d1_databases:[{binding:"DB",database_id:env.VDC_D1_ID,database_name:env.VDC_D1_DATABASE,migrations_dir:"migrations"}],
},null,2)+"\n");
