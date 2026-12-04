import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {fileURLToPath} from "node:url";
import {ageAt,readAnswers} from "../lib/domain.ts";
import {dateFr,dateTimeFr,parseTimestamp,timeFr,today,upcomingBirthdays} from "../lib/dates.ts";
import {permitted} from "../server/routes.ts";
import {RestD1} from "../server/d1.ts";
import {marriageYears,maxImportRows} from "../lib/couple-directory.ts";
import {readCoupleWorkbook} from "../lib/couple-workbook.ts";
import {returnPath} from "../lib/return-path.ts";
import {utils,write} from "xlsx";

test("l’âge est vérifié dès le deuxième anniversaire",()=>{
  assert.equal(ageAt("2024-11-28","2026-11-27").check,false);
  assert.equal(ageAt("2024-11-28","2026-11-28").check,true);
  assert.equal(ageAt("2024-02-29","2026-02-28").months,24);
});
test("les dates civiles et les horodatages sont affichés en français",()=>{
  assert.equal(dateFr("2026-12-01"),"mardi 1 décembre 2026");
  assert.equal(dateFr("2026-12-01","d MMMM"),"1 décembre");
  assert.equal(dateFr(null),"À confirmer");
  assert.equal(today(Date.parse("2026-11-28T23:30:00Z")),"2026-11-29");
  assert.equal(dateTimeFr(parseTimestamp("2026-11-28 23:30:00"),"d MMMM yyyy"),"29 novembre 2026");
  assert.equal(dateTimeFr(parseTimestamp("2026-07-08T23:15:00Z"),"d MMMM yyyy HH:mm"),"9 juillet 2026 01:15");
  assert.equal(timeFr("14:00"),"14 h");
  assert.equal(timeFr("01:25",2),"23 h 25");
});
test("les anniversaires sont inclus du jour même à 29 jours, même en janvier",()=>{
  const people=[
    {name:"Trop tard",birth_day:14,birth_month:1},
    {name:"À 29 jours",birth_day:13,birth_month:1},
    {name:"Hier",birth_day:14,birth_month:12},
    {name:"Aujourd’hui",birth_day:15,birth_month:12},
  ];
  assert.deepEqual(upcomingBirthdays(people,"2026-12-15"),[
    {name:"Aujourd’hui",date:"2026-12-15"},
    {name:"À 29 jours",date:"2027-01-13"},
  ]);
  const leapBirthday=[{name:"Lucie",birth_day:29,birth_month:2}];
  assert.deepEqual(upcomingBirthdays(leapBirthday,"2027-02-01"),[{name:"Lucie",date:"2027-02-28"}]);
  assert.deepEqual(upcomingBirthdays(leapBirthday,"2028-02-01"),[{name:"Lucie",date:"2028-02-29"}]);
});
test("les schémas des inscriptions séparent les parcours",()=>{
  assert.throws(()=>readAnswers("fiances",{first:"Inès",last:"Martin"}));
  assert.equal(readAnswers("regularisation",{first:"Inès",last:"Martin",phone:"0600000000",campus:"Lyon"}).first,"Inès");
  assert.throws(()=>readAnswers("enfants",{parent:"Parent test",email:"pas-un-email"}));
});
test("la migration reprend le référent mariage pour les deux formulaires",()=>{
  const database=new DatabaseSync(":memory:");
  try {
    const readMigration=(name:string)=>readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8");
    database.exec(readMigration("0002_dossiers.sql"));
    database.exec("INSERT INTO member(id,name,email,pastoral) VALUES(2,'Mariage','mariage@example.test',1),(4,'Enfants','enfants@example.test',0)");
    database.exec("UPDATE settings SET marriage_intake=2,child_intake=4,delegate=1 WHERE id=1");
    database.exec(readMigration("0006_intake_by_form.sql"));
    const migrated=database.prepare("SELECT fiances_intake,regularisation_intake,child_intake,delegate FROM settings WHERE id=1").get();
    assert.deepEqual({...migrated},{fiances_intake:2,regularisation_intake:2,child_intake:4,delegate:1});
  } finally {
    database.close();
  }
});
test("les durées et les réponses oui/non sont validées et conservées dans le dossier",()=>{
  const couple={
    first:"Inès",last:"Martin",campus:"Lyon",partner:"Noé Bernard",partner_campus:"Lyon",
    baptism:{answer:"Oui",detail:{amount:1,unit:"années"}},partner_baptism:"Non",
    since:{amount:0,unit:"jours"},partner_since:"Depuis la rentrée",
    family_agreement:"Non",address:"Lyon",phone:"0600000000",email:"couple@example.test",
    ministry:{answer:"Oui",detail:"Accueil"},
  };
  const answers=readAnswers("fiances",couple);
  assert.equal(answers.since,"0 jours");
  assert.equal(answers.partner_since,"Depuis la rentrée");
  assert.equal(answers.baptism,"Oui · 1 année");
  assert.equal(answers.family_agreement,"Non");
  assert.equal(answers.ministry,"Oui · Accueil");
  assert.throws(()=>readAnswers("fiances",{...couple,family_agreement:""}));
  assert.throws(()=>readAnswers("fiances",{...couple,since:{amount:-1,unit:"mois"}}));
  assert.throws(()=>readAnswers("fiances",{...couple,since:{amount:2,unit:"heures"}}));
});
test("les routes déclarent les méthodes nécessaires",()=>{
  assert.equal(permitted("auth/sign-in/email","POST"),true);
  assert.equal(permitted("auth/sign-up/email","POST"),false);
  assert.equal(permitted("auth/change-password","POST"),true);
  assert.equal(permitted("auth/change-password","GET"),false);
  assert.equal(permitted("vdc/equipe/compte","POST"),true);
  assert.equal(permitted("vdc/equipe/compte","GET"),false);
  assert.equal(permitted("vdc/equipe/habilitation","POST"),true);
  assert.equal(permitted("vdc/equipe/habilitation","GET"),false);
  assert.equal(permitted("vdc/equipe/nom","POST"),true);
  assert.equal(permitted("vdc/equipe/nom","GET"),false);
  assert.equal(permitted("vdc/dossiers/123/decider","GET"),false);
  assert.equal(permitted("vdc/dossiers/123/decider","POST"),true);
  assert.equal(permitted("vdc/dossiers/123/notes","POST"),true);
  assert.equal(permitted("vdc/dossiers/123/notes","GET"),false);
  assert.equal(permitted("vdc/inscriptions/enfants","GET"),true);
  assert.equal(permitted("vdc/equipe/photo","POST"),true);
  assert.equal(permitted("vdc/equipe/photo/3","GET"),true);
  assert.equal(permitted("vdc/equipe/photo/3","POST"),false);
  assert.equal(permitted("vdc/repertoire-couples","GET"),true);
  assert.equal(permitted("vdc/repertoire-couples/import","POST"),true);
  assert.equal(permitted("vdc/repertoire-couples/import","GET"),false);
});

test("D1 REST conserve les paramètres, les colonnes et le regroupement des écritures",async t=>{
  const token="d1-test-only";
  const database=new RestD1("account-test","database-test",token);
  const transport=t.mock.method(globalThis,"fetch",async (target:RequestInfo|URL,options?:RequestInit)=>{
    if(String(target).endsWith("/raw")){
      return Response.json({success:true,result:[{success:true,results:{columns:["second","first"],rows:[[2,1]]}}]});
    }
    const json=JSON.parse(String(options?.body));
    const count=json.batch?.length??1;
    return Response.json({success:true,result:Array.from({length:count},(_,i)=>({
      success:true,meta:{changes:i},results:[],
    }))});
  });
  assert.deepEqual(await database.prepare("select 2, 1").raw({columnNames:true}),[["second","first"],[2,1]]);
  const results=await database.batch([
    database.prepare("update a set b=? where id=?").bind(null,2),
    database.prepare("delete from a where b=?").bind(true),
  ]);
  assert.equal(results[1].meta.changes,1);
  const [target,options]=transport.mock.calls[1].arguments;
  assert.ok(String(target).endsWith("/database-test/query"));
  assert.equal(new Headers(options?.headers).get("authorization"),"Bearer "+token);
  assert.equal(options?.redirect,"error");
  assert.deepEqual(JSON.parse(String(options?.body)),{batch:[
    {sql:"update a set b=? where id=?",params:[null,2]},
    {sql:"delete from a where b=?",params:[1]},
  ]});
  assert.equal(transport.mock.callCount(),2);
});

test("D1 REST rejette les résultats partiels",async t=>{
  const database=new RestD1("account-test","database-test","test");
  t.mock.method(globalThis,"fetch",async ()=>Response.json({success:true,result:[{success:true}]}));
  await assert.rejects(database.batch([database.prepare("SELECT 1"),database.prepare("SELECT 2")]),/n’a pas exécuté/);
});

test("le contrôle de livraison valide la configuration avant une migration",()=>{
  const env={
    NODE_ENV:"test" as const,
    VDC_RELEASE_SHA:"a".repeat(40),
    VDC_APP_ORIGIN:"https://site.example.test",
    CLOUDFLARE_ACCOUNT_ID:"compte-factice",
    CLOUDFLARE_API_TOKEN:"jeton-factice",
    VERCEL_PRODUCTION_HOOK:"https://api.vercel.com/v1/integrations/deploy/project-factice/hook-factice",
  };
  const script=fileURLToPath(new URL("./release.mjs",import.meta.url));
  const check=(overrides:Record<string,string>={})=>spawnSync(process.execPath,[script,"preflight"],{
    encoding:"utf8",env:{...env,...overrides},
  });
  assert.equal(check().status,0);
  const invalidOrigin=check({VDC_APP_ORIGIN:env.VDC_APP_ORIGIN+"/api"});
  assert.equal(invalidOrigin.status,1);
  assert.match(invalidOrigin.stderr,/VDC_APP_ORIGIN/);
  const missingHook=check({VERCEL_PRODUCTION_HOOK:""});
  assert.equal(missingHook.status,1);
  assert.match(missingHook.stderr,/VERCEL_PRODUCTION_HOOK/);
});

test("la connexion conserve une destination de l’espace équipe",()=>{
  assert.equal(returnPath("/dossiers/?id=couple&ouvrir=contact"),"/dossiers/?id=couple&ouvrir=contact");
  assert.equal(returnPath("/enfants?vue=jour-j"),"/enfants/?vue=jour-j");
  for(const value of [null,"https://example.test", "//example.test/dossiers/", "/\\example.test", "/connexion/","/api/health"]){
    assert.equal(returnPath(value),"/");
  }
});

test("la durée du mariage augmente à la date anniversaire",()=>{
  assert.equal(marriageYears("2016-06-10","2026-06-09"),9);
  assert.equal(marriageYears("2016-06-10","2026-06-10"),10);
  assert.equal(marriageYears("2020-02-29","2021-02-28"),1);
});

function workbook(rows:unknown[][],date1904=false){
  const book=utils.book_new();
  book.Workbook={WBProps:{date1904}};
  utils.book_append_sheet(book,utils.aoa_to_sheet([["Nom","Prénom(s) de monsieur","Prénom(s) de madame","Enfants","Date de mariage"],...rows]),"Couples");
  return write(book,{bookType:"xlsx",type:"array"}) as ArrayBuffer;
}

test("l’import Excel conserve les numéros de ligne et interprète les dates",()=>{
  const preview=readCoupleWorkbook(workbook([
    ["Petit","Joël","Alix","Luc;Zoé",36526],
    ["Rose","Sam","Ève",null,"29/02/2004"],
    ["Fève","David","Inès",null,"31/02/2020"],[],["Boyer","Jules","Éva"],
  ]));
  assert.deepEqual(preview.rows.map(({line,couple})=>[line,couple.marriageDay,couple.children]),[
    [2,"2000-01-01",["Luc","Zoé"]],[3,"2004-02-29",[]],[6,null,[]],
  ]);
  assert.deepEqual(preview.errors.map(error=>error.line),[4]);
  assert.equal(readCoupleWorkbook(workbook([["Petit","Joël","Alix",null,1]],true)).rows[0].couple.marriageDay,"1904-01-02");
  const extra=Array.from({length:maxImportRows+1},()=>["Petit","Joël","Alix"]);
  assert.throws(()=>readCoupleWorkbook(workbook(extra)),/dépasse 1000 lignes/);
});
