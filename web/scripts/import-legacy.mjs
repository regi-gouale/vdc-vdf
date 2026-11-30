import {DatabaseSync} from "node:sqlite";
import {existsSync} from "node:fs";
import {databaseTarget,executeSql,insert} from "./database.mjs";

const args=process.argv.slice(2);
const index=args.indexOf("--from");
const source=index>=0?args[index+1]:undefined;
if(!source||!existsSync(source))throw Error("Indiquez --from suivi du fichier SQLite à importer.");
const target=databaseTarget(args);
const db=new DatabaseSync(source,{readOnly:true});
db.exec("BEGIN");
const tables=["member","assignment","ceremony","dossier","follower","checklist","activity","ceremony_team"];
const output=[];
for(const table of tables){
  const rows=db.prepare(`SELECT * FROM "${table}"`).all();
  for(const row of rows){
    if(table==="member")delete row.password;
    output.push(insert(table,row));
  }
  console.log(`${table} · ${rows.length}`);
}
const settings=db.prepare("SELECT marriage_intake,child_intake,delegate FROM settings WHERE id=1").get();
if(settings)output.push(insert("settings",{
  id:1,...settings,fiances_intake:settings.marriage_intake,regularisation_intake:settings.marriage_intake,
}).replace("INSERT INTO","INSERT OR REPLACE INTO"));
db.close();
executeSql(output.join("\n")+"\n",target);
