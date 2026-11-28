import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {insert} from "./database.mjs";

export function verifyRestore(run,source){
  const copy=join(source,"restored");
  run(["d1","migrations","apply","DB","--local","--persist-to",copy]);
  const tables=["user","account","member","member_photo","assignment","ceremony","dossier","dossier_note","follower","checklist","activity","ceremony_team","couple_directory"];
  const read=(store,sql)=>JSON.parse(run(["d1","execute","DB","--local","--persist-to",store,"--json","--command",sql]))[0].results;
  const payload=tables.map(table=>[table,read(source,`SELECT * FROM "${table}" ORDER BY rowid`)]);
  const configuration=read(source,"SELECT * FROM settings WHERE id=1")[0];
  const file=join(source,"restore.sql");
  const sql=payload.flatMap(([table,rows])=>rows.map(row=>insert(table,row)));
  sql.push("DELETE FROM settings;",insert("settings",configuration));
  writeFileSync(file,sql.join("\n"),{mode:0o600});
  run(["d1","execute","DB","--local","--persist-to",copy,"--file",file]);
  for(const [table,expected] of payload) {
    assert.deepEqual(read(copy,`SELECT * FROM "${table}" ORDER BY rowid`),expected,table);
  }
  assert.deepEqual(read(copy,"SELECT * FROM settings WHERE id=1"),[configuration]);
  assert.ok(readFileSync(file).length>0);
  console.log("Restauration locale : comptes, dossiers, affectations, notes et historique vérifiés dans une D1 distincte.");
}
