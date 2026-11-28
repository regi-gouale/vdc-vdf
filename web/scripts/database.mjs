import {spawnSync} from "node:child_process";
import {chmodSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

export function literal(value){
  return value===null?"NULL":typeof value==="number"?String(value):"'"+String(value).replaceAll("'","''")+"'";
}
export function executeSql(sql,args){
  const dir=mkdtempSync(join(tmpdir(),"vdc-sql-"));
  const file=join(dir,"database.sql");
  try {
    writeFileSync(file,sql,{mode:0o600});
    chmodSync(file,0o600);
    const result=spawnSync("npx",["--no-install","wrangler","d1","execute","DB","--file",file,...args],{stdio:"inherit",env:{...process.env,VDC_ACCOUNT_PASSWORD:undefined}});
    if(result.status!==0) throw Error("La commande D1 a échoué.");
  } finally {rmSync(dir,{recursive:true,force:true});}
}
export function insert(table,row){
  const cols=Object.keys(row);
  return `INSERT INTO "${table}" (${cols.map(c=>'"'+c+'"').join(",")}) VALUES (${Object.values(row).map(literal).join(",")});`;
}
export function databaseTarget(args) {
  const remote = args.includes("--remote");
  if (remote === args.includes("--local")) throw Error("Indiquez --local ou --remote.");
  return remote ? ["--remote","--config","wrangler.production.json"] : ["--local"];
}
