import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {ageAt,readAnswers} from "../lib/domain.ts";
import {permitted,proxy} from "../lib/gateway.ts";
import {marriageYears,maxImportRows} from "../lib/couple-directory.ts";
import {readCoupleWorkbook} from "../lib/couple-workbook.ts";
import {returnPath} from "../lib/return-path.ts";
import {utils,write} from "xlsx";

test("l’âge est vérifié dès le deuxième anniversaire",()=>{
  assert.equal(ageAt("2024-11-28","2026-11-27").check,false);
  assert.equal(ageAt("2024-11-28","2026-11-28").check,true);
  assert.equal(ageAt("2024-02-29","2026-02-28").months,24);
});
test("les schémas des inscriptions séparent les parcours",()=>{
  assert.throws(()=>readAnswers("fiances",{first:"Inès",last:"Martin"}));
  assert.equal(readAnswers("regularisation",{first:"Inès",last:"Martin",phone:"0600000000",campus:"Lyon"}).first,"Inès");
  assert.throws(()=>readAnswers("enfants",{parent:"Parent test",email:"pas-un-email"}));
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
test("la passerelle expose les méthodes nécessaires",()=>{
  assert.equal(permitted("auth/sign-in/email","POST"),true);
  assert.equal(permitted("auth/sign-up/email","POST"),false);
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

test("la passerelle transmet la session et limite les écritures à l’origine du site",async t=>{
  const config={
    VDC_APP_ORIGIN:"https://site.example.test",
    VDC_API_ORIGIN:"https://worker.example.test",
    VDC_GATEWAY_SECRET:"g".repeat(32),
  };
  for(const [name,value] of Object.entries(config)){
    const previous=process.env[name];
    t.after(()=>{
      if(previous===undefined)delete process.env[name];
      else process.env[name]=previous;
    });
    process.env[name]=value;
  }
  const cookie="__Secure-vdc.session_token=factice; Path=/; HttpOnly; Secure";
  const upstream=t.mock.method(globalThis,"fetch",async (_target:RequestInfo|URL,_options?:RequestInit)=>new Response("{}",{
    headers:{"content-type":"application/json","set-cookie":cookie},
  }));
  const signIn=["auth","sign-in","email"];
  const url=`${config.VDC_APP_ORIGIN}/api/${signIn.join("/")}?source=site`;
  const response=await proxy(new Request(url,{
    method:"POST",
    headers:{origin:config.VDC_APP_ORIGIN,cookie:"vdc=factice","x-vdc-gateway":"fourni par le client"},
    body:"{}",
  }),signIn);
  const [target,options]=upstream.mock.calls[0].arguments;
  const forwarded=new Headers(options?.headers);
  assert.equal(String(target),`${config.VDC_API_ORIGIN}/api/${signIn.join("/")}?source=site`);
  assert.equal(forwarded.get("x-vdc-gateway"),config.VDC_GATEWAY_SECRET);
  assert.equal(forwarded.get("cookie"),"vdc=factice");
  assert.deepEqual(response.headers.getSetCookie(),[cookie]);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.equal((await proxy(new Request(url,{method:"POST",headers:{origin:"https://other.example.test"}}),signIn)).status,403);
  assert.equal(upstream.mock.callCount(),1);
});

test("le contrôle de livraison valide la configuration avant une migration",()=>{
  const env={
    NODE_ENV:"test" as const,
    VDC_RELEASE_SHA:"a".repeat(40),
    VDC_API_ORIGIN:"https://worker.example.test",
    VDC_APP_ORIGIN:"https://site.example.test",
    VDC_GATEWAY_SECRET:"g".repeat(32),
    CLOUDFLARE_ACCOUNT_ID:"compte-factice",
    CLOUDFLARE_API_TOKEN:"jeton-factice",
    VERCEL_PRODUCTION_HOOK:"https://api.vercel.com/v1/integrations/deploy/project-factice/hook-factice",
  };
  const script=fileURLToPath(new URL("./release.mjs",import.meta.url));
  const check=(overrides:Record<string,string>={})=>spawnSync(process.execPath,[script,"preflight"],{
    encoding:"utf8",env:{...env,...overrides},
  });
  assert.equal(check().status,0);
  const invalidOrigin=check({VDC_API_ORIGIN:env.VDC_APP_ORIGIN+"/api"});
  assert.equal(invalidOrigin.status,1);
  assert.match(invalidOrigin.stderr,/VDC_API_ORIGIN/);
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
