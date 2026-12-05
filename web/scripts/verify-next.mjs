import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {hashPassword} from "better-auth/crypto";
import {addDays,format,getDate,getMonth,parseISO,subYears} from "date-fns";
import {today as parisToday} from "../lib/dates.ts";
import {insert} from "./database.mjs";

const dir=mkdtempSync(join(tmpdir(),"vdc-next-"));
const port=Number(process.env.VDC_TEST_PORT??4188);
const base=`http://127.0.0.1:${port}`;
const password="Vdc-test-next-"+randomUUID();
const passHash=await hashPassword(password);
const env={...process.env,WRANGLER_SEND_METRICS:"false"};
const cli=["--no-install","wrangler"];
function run(args){
  const r=spawnSync("npx",[...cli,...args],{encoding:"utf8",env});
  if(r.status!==0)throw Error(r.stdout+r.stderr);
  return r.stdout;
}
let server;
try{
  run(["d1","migrations","apply","DB","--local","--persist-to",dir]);
  const sql=join(dir,"seed.sql");
  const now=Date.now();
  const calendarDay=parseISO(parisToday(now));
  const dayIn=days=>format(addDays(calendarDay,days),"yyyy-MM-dd");
  const rows=[];
  for(const [i,name] of ["Leslie","Ruth","Camille","Événements"].entries()){
    const number=i+1,id="account-"+number,email=`member${number}@example.test`;
    const birthday=addDays(calendarDay,[1,15,33,1][i]);
    rows.push(insert("member",{id:number,name,email,director:+(i===0),pastoral:+(i===1),
      birth_day:getDate(birthday),birth_month:getMonth(birthday)+1,show_birthday:+(i!==3)}),
      insert("user",{id,name,email,emailVerified:0,createdAt:now,updatedAt:now}),
      insert("account",{id:"credential-"+number,userId:id,accountId:id,providerId:"credential",password:passHash,createdAt:now,updatedAt:now}));
  }
  const allPoles=["Mariage","Vie de couple","Admin & communication","Événements","Vie du département"];
  for(const [member,assigned] of [[2,allPoles],[3,allPoles],[4,["Mariage","Événements"]]]){
    for(const pole of assigned)rows.push(insert("assignment",{member_id:member,pole,role:"Membre"}));
  }
  const future=dayIn(14);
  const later=dayIn(28);
  const past=dayIn(-35);
  const equalsTwo=format(subYears(parseISO(future),2),"yyyy-MM-dd");
  const legacyAnswers={
    first:"Inès",last:"Martin",campus:"Lyon",since:"Depuis la rentrée",baptism:"Oui, depuis 2 ans",
    partner:"Noé Bernard",partner_campus:"Lyon",partner_baptism:"En décembre 2021",family_agreement:"Non",
    ministry:"Non",address:"Lyon",phone:"0600000000",email:"couple@example.test",
  };
  rows.push(insert("marriage_training",{name:"Promotion de recette",opens:past,audience:"both"}),
    insert("ceremony",{id:"presentation",day:future,place:"Lyon",open:1,created_by:1}),
    insert("ceremony",{id:"presentation-b",day:later,place:"Vaulx",open:1,created_by:1}),
    insert("ceremony",{id:"presentation-past",day:past,place:"Ville historique",open:1,created_by:1}),
    "UPDATE settings SET marriage_intake=2,fiances_intake=2,regularisation_intake=2,child_intake=4 WHERE id=1;",
    insert("dossier",{id:"couple",formation:"Promotion de recette",kind:"fiances",title:"Couple de recette",stage:4,ref:2,action:"Valider",answers:JSON.stringify(legacyAnswers),note:"Note réservée"}),
    insert("follower",{dossier_id:"couple",member_id:3}),
    insert("dossier",{id:"enfant-confirme",kind:"enfants",title:"Enfant confirmé de recette",ref:4,action:"Vérifier la présence",
      event_id:"presentation",birth:dayIn(-180),participation:"confirmed",answers:"{}"}));
  writeFileSync(sql,rows.join("\n"),{mode:0o600});
  run(["d1","execute","DB","--local","--persist-to",dir,"--file",sql]);
  const mailLog=join(dir,"mail.jsonl");
  writeFileSync(mailLog,"",{mode:0o600});
  const mailRetrySecret=randomUUID();
  server=spawn(process.execPath,["--import","./scripts/mock-usesend.mjs","node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{
    stdio:["ignore","pipe","pipe"],detached:true,
    env:{...env,BETTER_AUTH_URL:base,BETTER_AUTH_SECRET:randomUUID()+randomUUID(),VDC_D1_LOCAL:"1",VDC_D1_PERSIST:dir,
      VDC_MAIL_FROM:"vdc@example.test",VDC_USESEND_API_KEY:"mock-key",VDC_TEST_MAIL_LOG:mailLog,VDC_MAIL_RETRY_SECRET:mailRetrySecret},
  });
  let logs="";
  server.stdout.on("data",chunk=>logs=(logs+chunk).slice(-5000));
  server.stderr.on("data",chunk=>logs=(logs+chunk).slice(-5000));
  let online=false;
  for(let i=0;i<45;i++){
    try{const response=await fetch(base+"/api/health");if(response.ok){online=true;break;}}catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(!online)throw Error("Next.js indisponible. "+logs);
  const origin={Origin:base,"Content-Type":"application/json"};
  const call=(path,data,cookie)=>fetch(base+path,{method:data===undefined?"GET":"POST",headers:{...origin,...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});
  const loginPath="/api/auth/sign-in/email";
  for(const path of [loginPath,"/api/vdc/inscriptions/fiances"]){
    const crossOrigin=await fetch(base+path,{method:"POST",headers:{...origin,Origin:"https://ailleurs.example.test"},body:"{}"});
    assert.equal(crossOrigin.status,403);
  }
  assert.equal((await call("/api/auth/sign-up/email",{})).status,404);
  const login=async member=>{
    const response=await call(loginPath,{email:`member${member}@example.test`,password});
    assert.equal(response.status,200,await response.clone().text());
    assert.equal(response.headers.get("cache-control"),"no-store");
    return response.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
  };
  const [ruth,camille,leslie,children]=await Promise.all([2,3,1,4].map(login));
  const allMail=()=>readFileSync(mailLog,"utf8").trim().split("\n").filter(Boolean).map(line=>JSON.parse(line));
  const invitePath="/api/vdc/equipe/inviter",acceptPath="/api/vdc/invitation";
  const invitedEmail="invite-api@example.test";
  const invitation={email:invitedEmail};
  assert.equal((await call(invitePath,invitation)).status,401);
  assert.equal((await call(invitePath,invitation,ruth)).status,403);
  assert.equal((await call(invitePath,{email:"email invalide"},leslie)).status,400);
  assert.equal((await call(invitePath,{email:"member1@example.test"},leslie)).status,409);
  assert.equal((await call(invitePath,invitation,leslie)).status,201);
  const readInvitation=email=>{
    const message=allMail().findLast(item=>item.to===email&&item.key.startsWith("vdc-team-invitation-"));
    assert.ok(message,"Invitation absente dans le journal useSend de recette");
    return new URL(message.text.split("\n").find(line=>line.startsWith(base+"/invitation/")));
  };
  const invitedLink=readInvitation(invitedEmail);
  assert.equal(invitedLink.search,"");
  assert.ok(invitedLink.hash);
  assert.equal((await fetch(invitedLink)).status,200);
  assert.equal((await call(loginPath,{email:invitedEmail,password})).status,401);
  assert.equal((await call(invitePath,invitation,leslie)).status,201);
  assert.equal(readInvitation(invitedEmail).href,invitedLink.href);
  const token=invitedLink.hash.slice(1);
  const last=token.endsWith("0")?"1":"0";
  assert.equal((await call(acceptPath,{token:token.slice(0,-1)+last,password})).status,409);
  assert.equal((await call(acceptPath,{token,password:"court"})).status,400);
  const concurrent=await Promise.all([call(acceptPath,{token,password}),call(acceptPath,{token,password})]);
  assert.deepEqual(concurrent.map(response=>response.status).sort(),[201,409]);
  assert.equal((await call(acceptPath,{token,password})).status,409);
  const invitedLogin=await call(loginPath,{email:invitedEmail,password});
  assert.equal(invitedLogin.status,200);
  const invitedCookies=invitedLogin.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
  const invitedSpace=await (await call("/api/vdc/espace",undefined,invitedCookies)).json();
  assert.equal(invitedSpace.member.director,0);
  assert.equal(invitedSpace.member.pastoral,0);
  assert.equal((await call(invitePath,invitation,leslie)).status,409);
  const birthdaySpace=await (await call("/api/vdc/espace",undefined,ruth)).json();
  assert.deepEqual(birthdaySpace.team.birthdays,[{name:"Leslie",date:dayIn(1)},{name:"Ruth",date:dayIn(15)}]);
  const createAccount="/api/vdc/equipe/compte";
  const changePassword="/api/auth/change-password";
  const initialPassword="Vdc-initial-"+randomUUID(),newPassword="Vdc-nouveau-"+randomUUID();
  const account={name:"Collaboration de recette",email:"collaborateur-api@example.test",password:initialPassword};
  assert.equal((await call(createAccount,account)).status,401);
  assert.equal((await call(createAccount,account,ruth)).status,403);
  assert.equal((await call(createAccount,{...account,director:true},leslie)).status,400);
  assert.equal((await call(createAccount,{...account,password:"court"},leslie)).status,400);
  const creations=await Promise.all([account,{...account,email:account.email.toUpperCase()}]
    .map(body=>call(createAccount,body,leslie)));
  assert.deepEqual(creations.map(response=>response.status).sort(),[200,409]);
  const credentials=pwd=>call(loginPath,{email:account.email,password:pwd});
  const cookieOf=response=>response.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
  const signedIn=await credentials(initialPassword),otherSignIn=await credentials(initialPassword);
  assert.equal(signedIn.status,200);
  assert.equal(otherSignIn.status,200);
  const collaborator=cookieOf(signedIn),otherSession=cookieOf(otherSignIn);
  const collaboratorSpace=await (await call("/api/vdc/espace",undefined,collaborator)).json();
  assert.equal(collaboratorSpace.member.director,0);
  assert.equal(collaboratorSpace.member.pastoral,0);
  assert.deepEqual(collaboratorSpace.cases,[]);
  assert.equal((await call(createAccount,account,collaborator)).status,403);
  const rename="/api/vdc/equipe/nom",newName="Élodie D’Angelo";
  assert.equal((await call(rename,{name:newName})).status,401);
  assert.equal((await call(rename,{name:"   "},collaborator)).status,400);
  assert.equal((await call(rename,{name:"a".repeat(121)},collaborator)).status,400);
  assert.equal((await call(rename,{name:newName,target:1},collaborator)).status,400);
  assert.equal((await call(rename,{name:"  "+newName+"  "},collaborator)).status,200);
  const renamed=await (await call("/api/vdc/espace",undefined,otherSession)).json();
  assert.equal(renamed.member.id,collaboratorSpace.member.id);
  assert.equal(renamed.member.name,newName);
  assert.equal(renamed.member.director,0);
  assert.equal(renamed.team.people.find(person=>person.id===renamed.member.id)?.name,newName);
  assert.equal(renamed.team.people.some(person=>person.id===1),false);
  const authProfile=(await (await call("/api/auth/get-session",undefined,otherSession)).json()).user;
  assert.equal(authProfile.name,newName);
  assert.equal(authProfile.email,account.email);
  assert.equal((await call(changePassword,{currentPassword:initialPassword,newPassword})).status,401);
  const incorrect=await call(changePassword,{currentPassword:newPassword,newPassword},collaborator);
  assert.equal(incorrect.status,400);
  assert.equal((await incorrect.json()).code,"INVALID_PASSWORD");
  const changed=await call(changePassword,{currentPassword:initialPassword,newPassword,revokeOtherSessions:false},collaborator);
  assert.equal(changed.status,200);
  assert.equal((await call("/api/vdc/espace",undefined,cookieOf(changed))).status,200);
  assert.equal((await call("/api/vdc/espace",undefined,otherSession)).status,401);
  assert.equal((await credentials(initialPassword)).status,401);
  assert.equal((await credentials(newPassword)).status,200);
  const permissions="/api/vdc/equipe/habilitation",reception="/api/vdc/equipe/reception";
  const assignment={target:collaboratorSpace.member.id,pastoral:true};
  const newReception={fiances:2,regularisation:assignment.target,children:4};
  const previousReception={fiances:2,regularisation:2,children:4};
  const collaboratorSession=cookieOf(changed);
  assert.ok(collaboratorSpace.team.people.every(person=>!("email" in person)));
  assert.equal((await call(permissions,assignment)).status,401);
  assert.equal((await call(permissions,assignment,ruth)).status,403);
  assert.equal((await call(permissions,{...assignment,target:1},leslie)).status,400);
  assert.equal((await call(reception,newReception,collaboratorSession)).status,403);
  assert.equal((await call(reception,newReception,leslie)).status,200);
  assert.equal((await call(reception,{...previousReception,fiances:99999},leslie)).status,400);
  assert.equal((await call(permissions,assignment,leslie)).status,200);
  const afterGrant=await (await call("/api/vdc/espace",undefined,collaboratorSession)).json();
  assert.equal(afterGrant.member.pastoral,1);
  assert.deepEqual(afterGrant.cases,[]);
  assert.equal((await call("/api/vdc/dossiers/couple",undefined,collaboratorSession)).status,404);
  assert.equal((await call(reception,newReception,leslie)).status,200);
  assert.equal((await call(permissions,{...assignment,pastoral:false},leslie)).status,200);
  const afterSelection=await (await call("/api/vdc/espace",undefined,leslie)).json();
  assert.equal(afterSelection.team.config.fiances_intake,2);
  assert.equal(afterSelection.team.config.regularisation_intake,assignment.target);
  assert.equal(afterSelection.team.people.find(person=>person.id===assignment.target)?.email,account.email);
  assert.equal(afterSelection.team.people.find(person=>person.id===assignment.target)?.pastoral,0);
  const fiancesForm="/api/vdc/inscriptions/fiances",regularisationForm="/api/vdc/inscriptions/regularisation";
  const childForm="/api/vdc/inscriptions/enfants",ceremonyPath="/api/vdc/equipe/ceremonie";
  const publicIntake=async path=>(await (await call(path)).json()).active;
  const updateFiances={kind:"fiances",recipient:null,expectedRecipient:2};
  const updateRegularisation={kind:"regularisation",recipient:null,expectedRecipient:assignment.target};
  assert.equal((await call(reception,updateFiances,ruth)).status,403);
  assert.deepEqual((await Promise.all([updateFiances,updateRegularisation].map(body=>call(reception,body,leslie)))).map(r=>r.status),[200,200]);
  const memberIntake=(await (await call("/api/vdc/espace",undefined,camille)).json()).team;
  assert.equal(memberIntake.config,null);
  assert.deepEqual(memberIntake.intake,{fiances:false,regularisation:false,enfants:true});
  assert.equal(await publicIntake(fiancesForm),false);
  assert.equal(await publicIntake(regularisationForm),false);
  assert.equal((await call(reception,{...updateFiances,recipient:2},leslie)).status,409);
  const openFiances={...updateFiances,expectedRecipient:null,recipient:2};
  assert.equal((await call(reception,{...openFiances,recipient:99999},leslie)).status,400);
  assert.equal((await call(reception,{...openFiances,recipient:1},leslie)).status,200);
  assert.equal(await publicIntake(fiancesForm),true);
  assert.equal((await call(reception,{...openFiances,expectedRecipient:1},leslie)).status,200);
  assert.equal(await publicIntake(fiancesForm),true);
  assert.equal(await publicIntake(regularisationForm),false);

  const ceremony={id:"presentation",day:future,place:"Lyon"};
  const nextCeremony={id:"presentation-b",day:later,place:"Vaulx"};
  for(const event of [ceremony,nextCeremony])assert.equal((await call(ceremonyPath,{...event,open:false},leslie)).status,200);
  assert.equal(await publicIntake(childForm),false);
  const updateChildren={kind:"enfants",expectedRecipient:4,recipient:3};
  assert.equal((await call(reception,updateChildren,leslie)).status,409,"Une cérémonie passée ne peut pas ouvrir le formulaire.");
  for(const event of [ceremony,nextCeremony])assert.equal((await call(ceremonyPath,{...event,open:true},leslie)).status,200);
  assert.equal((await call(reception,updateChildren,leslie)).status,200);
  assert.equal(await publicIntake(childForm),true);

  assert.equal((await call(reception,{...newReception,fiances:null},leslie)).status,200);
  assert.equal((await (await call(fiancesForm)).json()).active,false);
  assert.equal((await call(fiancesForm,{formation:"Promotion de recette",answers:legacyAnswers})).status,409);
  assert.equal((await (await call(regularisationForm)).json()).active,true);
  assert.equal((await call(reception,{...newReception,regularisation:null},leslie)).status,200);
  assert.equal((await (await call(fiancesForm)).json()).active,true);
  assert.equal((await (await call(regularisationForm)).json()).active,false);
  assert.equal((await (await call("/api/vdc/inscriptions/enfants")).json()).active,true);
  assert.equal((await call(reception,previousReception,leslie)).status,200);
  assert.equal((await call(permissions,{...assignment,pastoral:false},leslie)).status,200);
  const afterRevocation=await (await call("/api/vdc/espace",undefined,collaboratorSession)).json();
  assert.equal(afterRevocation.member.pastoral,0);
  assert.equal((await call("/api/vdc/equipe/ceremonie",{day:future,place:"Non autorisé",open:false},ruth)).status,403);
  assert.equal((await call("/api/vdc/dossiers/couple")).status,401);
  assert.equal((await call("/api/vdc/dossiers/enfant-confirme",undefined,ruth)).status,404);
  const oversight=await (await call("/api/vdc/espace",undefined,leslie)).json();
  assert.deepEqual(oversight.cases.map(row=>row.id).sort(),["couple","enfant-confirme"]);
  const directorChild=await (await call("/api/vdc/dossiers/enfant-confirme",undefined,leslie)).json();
  assert.equal(directorChild.id,"enfant-confirme");
  assert.equal(directorChild.editable,true);
  const couplePath="/api/vdc/dossiers/couple";
  const readCouple=async cookie=>(await call(couplePath,undefined,cookie)).json();
  const original=await readCouple(ruth);
  assert.equal(original.note,"Note réservée");
  assert.deepEqual(original.notes,[{id:"legacy",body:"Note réservée",created_at:null,updated_at:null}]);
  const directorView=await readCouple(leslie);
  assert.deepEqual(directorView.notes,original.notes);
  assert.equal(directorView.editable,true);
  assert.equal(directorView.canCheckDay,true);
  assert.equal(directorView.pastoral,false);
  assert.equal((await call(couplePath+"/decider",{decision:"waiting",revision:0},leslie)).status,403);
  const followerView=await readCouple(camille);
  assert.equal("note" in followerView,false);
  assert.equal("notes" in followerView,false);
  assert.equal((await call("/api/vdc/dossiers/couple/note",{note:"Interdit"},camille)).status,403);
  assert.equal((await call(couplePath+"/notes",{body:"Interdit",revision:0},camille)).status,403);
  assert.equal((await call(couplePath+"/notes",{body:"   ",revision:0},ruth)).status,400);
  assert.equal((await call("/api/vdc/dossiers/couple/date",{day:future,time:"14:00",place:"Lyon",revision:0},ruth)).status,409);
  const today=parisToday();
  assert.equal((await call(couplePath+"/decider",{day:today,decision:"approved",note:"Suivi pastoral privé",revision:0},ruth)).status,200);
  assert.equal((await call(couplePath+"/date",{day:future,time:"14:00",place:"Lyon",revision:1},leslie)).status,403);
  assert.equal((await call("/api/vdc/dossiers/couple/date",{day:future,time:"14:00",place:"Lyon",revision:1},ruth)).status,200);
  assert.equal((await call(couplePath+"/check",{section:"prep",item:"rehearsal",checked:true},camille)).status,403);
  assert.equal((await call(couplePath+"/check",{section:"prep",item:"rehearsal",checked:true},leslie)).status,200);
  assert.equal((await readCouple(ruth)).checked.rehearsal.name,"Leslie");
  assert.equal((await call(couplePath+"/check",{section:"avant",item:"sound",checked:true},leslie)).status,200);
  assert.equal((await call("/api/vdc/dossiers/couple/check",{section:"avant",item:"signal",checked:true},camille)).status,409);
  assert.equal((await call("/api/vdc/dossiers/couple/check",{section:"avant",item:"civil",checked:true},camille)).status,200);
  assert.equal((await call("/api/vdc/dossiers/couple/check",{section:"avant",item:"signal",checked:true},camille)).status,200);
  const writes=await Promise.all([[ruth,"Version A"],[leslie,"Version B"]]
    .map(([cookie,body])=>call(couplePath+"/notes",{body,revision:2},cookie)));
  assert.deepEqual(writes.map(result=>result.status).sort(),[200,409]);
  const thread=await readCouple(ruth);
  const entry=thread.notes.at(-1);
  assert.equal(thread.notes.length,3);
  assert.deepEqual(thread.notes.slice(0,2).map(note=>note.body),["Note réservée","Suivi pastoral privé"]);
  assert.equal((await call("/api/vdc/dossiers/enfant-confirme/notes",{id:entry.id,body:"Autre dossier",revision:0},children)).status,404);
  assert.equal((await call(couplePath+"/notes",{id:entry.id,body:"Note de recette modifiée",revision:thread.revision},leslie)).status,200);
  const edited=await readCouple(ruth);
  assert.deepEqual(edited.notes.map(note=>note.id),thread.notes.map(note=>note.id));
  assert.equal(edited.notes.at(-1).body,"Note de recette modifiée");
  assert.ok(edited.notes.at(-1).updated_at);
  assert.equal(edited.ref,2);
  assert.equal(edited.history[0].name,"Leslie");
  assert.equal(JSON.stringify(await readCouple(camille)).includes("Suivi pastoral privé"),false);
  assert.deepEqual((await readCouple(leslie)).notes,edited.notes);
  assert.equal((await call(couplePath+"/suivi",{title:edited.title,coach:"Couple de soutien",action:edited.action,revision:edited.revision},leslie)).status,200);
  const tracking=await readCouple(ruth);
  assert.equal(tracking.coach,"Couple de soutien");
  assert.equal((await call(couplePath+"/equipe",{followers:[2,3],revision:tracking.revision},leslie)).status,400);
  assert.equal((await call(couplePath+"/equipe",{followers:[3],revision:tracking.revision},leslie)).status,200);
  assert.equal((await call("/api/vdc/equipe/delegation",{deputy:3,delegate:true},leslie)).status,200);
  assert.equal((await call("/api/vdc/dossiers/enfant-confirme",undefined,camille)).status,404);
  assert.equal("notes" in await readCouple(camille),false);
  assert.equal((await call(couplePath+"/notes",{body:"Interdit",revision:tracking.revision+1},camille)).status,403);
  assert.equal((await call("/api/vdc/equipe/organigramme",{target:2,assignments:allPoles.map(pole=>({pole,role:pole==="Mariage"?"Référent":"Membre"}))},camille)).status,200);
  // Exercise the two independent rights on a fixture account, then restore its access.
  const beforePhotoCheck=await (await call("/api/vdc/espace",undefined,camille)).json();
  for(const [right,status] of [["settingsShortcut",403],["photoShortcut",200]]){
    assert.equal((await call("/api/vdc/equipe/permissions",{target:3,permissions:[right]},leslie)).status,200);
    assert.equal((await call("/api/vdc/equipe/photo",{jpeg:null},camille)).status,status);
  }
  assert.equal((await call("/api/vdc/equipe/permissions",{target:3,permissions:beforePhotoCheck.permissions},leslie)).status,200);
  assert.equal((await call("/api/vdc/equipe/photo",{jpeg:null})).status,401);
  assert.equal((await call("/api/vdc/equipe/photo",{jpeg:null,target:3},leslie)).status,400);
  assert.equal((await call("/api/vdc/equipe/photo/3",{jpeg:null},leslie)).status,404);
  assert.equal((await call("/api/vdc/equipe/photo",{jpeg:"bm90IGEgcGhvdG8="},camille)).status,400);
  assert.equal((await call("/api/vdc/inscriptions/enfants",{answers:{parent:"Famille test",email:"parent@example.test"},event:"presentation",children:[{name:"Enfant test",birth:equalsTwo}]})).status,201);
  const childSpace=await (await call("/api/vdc/espace",undefined,children)).json();
  assert.equal(childSpace.cases.find(row=>row.title==="Enfant test")?.action,"Vérifier l’âge au jour de la cérémonie");
  const intakeCreated=await call("/api/vdc/inscription-interne/enfants",{
    answers:{parent:"Famille de recette",email:"famille@example.test"},event:"presentation-b",
    children:[{name:"Enfant inscrit par la responsable",birth:equalsTwo}],
  },leslie);
  assert.equal(intakeCreated.status,201);
  const {id:createdId}=await intakeCreated.json();
  const createdCase=await (await call("/api/vdc/dossiers/"+createdId,undefined,leslie)).json();
  assert.equal(createdCase.ref,4);
  assert.equal(createdCase.editable,true);
  const childPath="/api/vdc/dossiers/"+createdId;
  assert.equal((await call("/api/registration-mail",{})).status,404);
  const registration={first:"Inès",last:"Recette",phone:"0600000000",campus:{answer:"Non"}};
  assert.equal((await call(regularisationForm,{formation:"Promotion de recette",answers:registration})).status,400);
  assert.equal((await call(regularisationForm,{formation:"Promotion de recette",answers:{...registration,email:"regularisation@example.test"}})).status,201);
  assert.equal((await call(fiancesForm,{formation:"Promotion de recette",answers:legacyAnswers})).status,201);
  const childRegistration={answers:{parent:"Famille groupée",email:"groupe@example.test"},event:"presentation",
    children:[{name:"Premier enfant",birth:equalsTwo},{name:"Deuxième enfant",birth:equalsTwo}]};
  assert.equal((await call(childForm,childRegistration)).status,201);
  assert.equal((await call(childForm,{...childRegistration,website:"robot"})).status,201);
  const sentMail=()=>allMail().filter(item=>item.key.startsWith("vdc-registration-"));
  for(let i=0;i<30&&sentMail().length<10;i++)await new Promise(resolve=>setTimeout(resolve,100));
  const mail=sentMail();
  assert.equal(mail.filter(message=>message.to==="groupe@example.test").length,1);
  assert.equal(mail.filter(message=>message.to==="famille@example.test").length,1);
  assert.equal(mail.filter(message=>message.to==="parent@example.test").length,1);
  assert.equal(mail.filter(message=>message.to==="member4@example.test").length,3);
  assert.ok(mail.find(message=>message.to==="member4@example.test"&&message.text.includes(createdId)));
  assert.equal((await fetch(base+"/api/registration-mail",{method:"POST",headers:{Authorization:"Bearer "+mailRetrySecret}})).status,204);
  assert.equal(mail.filter(message=>message.to==="regularisation@example.test").length,1);
  assert.equal(mail.filter(message=>message.to==="couple@example.test").length,1);
  assert.equal(mail.filter(message=>message.to==="member2@example.test").length,2);
  assert.equal(new Set(mail.map(message=>message.key)).size,10);
  assert.equal(sentMail().length,10);

  assert.equal((await call(childPath+"/enfant",{
    title:createdCase.title,birth:createdCase.birth,known:"yes",presence:"unmarked",photo:"none",
    participation:"waiting",certificate:"draft",revision:createdCase.revision,
  },leslie)).status,200);
  const adjustedChild=await (await call(childPath,undefined,children)).json();
  assert.equal(adjustedChild.known,"yes");
  assert.equal(adjustedChild.ref,4);
  const inert=await (await call("/api/vdc/espace",undefined,ruth)).json();
  assert.equal(inert.cases.some(row=>row.title==="Enfant test"),false);
  const directory="/api/vdc/repertoire-couples";
  const family={familyName:"Bérard",husband:"Noé",wife:"Emma",children:["Léon"],marriageDay:"2010-05-10"};
  assert.equal((await call(directory)).status,401);
  assert.equal((await call(directory,family)).status,401);
  assert.equal((await call(directory+"/import",{rows:[{line:2,couple:family}]})).status,401);
  assert.equal((await call(directory,{...family,marriageDay:future},camille)).status,400);
  assert.equal((await call(directory,family,camille)).status,201);
  assert.equal((await call(directory,{...family,familyName:"berard",husband:"Noe"},ruth)).status,409);
  const {couples:[created]}=await (await call(directory+"?q=leon",undefined,leslie)).json();
  assert.deepEqual(created.children,["Léon"]);
  const {id,revision}=created;
  assert.equal((await call(directory+"/"+id,{...family,revision,children:["Léon","Lou"]},camille)).status,200);
  assert.equal((await call(directory+"/"+id,{...family,revision},ruth)).status,409);
  const bulk=Array.from({length:1000},(_,i)=>({line:i+2,couple:{
    ...family,familyName:i%500===0?"Bérard":`Volume ${String(i).padStart(3,"0")}`,
  }}));
  const importResponse=await call(directory+"/import",{rows:bulk},ruth);
  assert.equal(importResponse.status,200,await importResponse.clone().text());
  assert.deepEqual(await importResponse.json(),{inserted:998,duplicateRows:[2,502]});
  const second=await (await call(directory+"?q=volume&page=2",undefined,camille)).json();
  assert.equal(second.total,998);
  assert.equal(second.couples.length,25);
  assert.equal(second.couples[0].familyName,"Volume 026");
  const repeat=await call(directory+"/import",{rows:bulk.slice(0,26)},ruth);
  assert.equal((await repeat.json()).inserted,0);
  assert.deepEqual((await (await call(directory+"?q=berard",undefined,ruth)).json()).couples[0].children,["Léon","Lou"]);
  assert.ok((await fetch(base+"/inscriptions/fiances/")).ok);
  assert.ok((await fetch(base+"/inscriptions/regularisation/")).ok);
  assert.ok((await fetch(base+"/inscriptions/enfants/")).ok);
  if(process.argv.includes("--browser")){
    assert.equal((await call(permissions,{target:4,pastoral:true},leslie)).status,200);
    const {verifyBrowser}=await import("./verify-browser.mjs");
    await verifyBrowser(base,password,readInvitation);
  }
  if(process.argv.includes("--load")){
    for(const clients of [10,20,30]){
      const durations=[];
      await Promise.all(Array.from({length:clients},async (_,i)=>{
        const cookie=i%2?ruth:camille;
        for(let j=0;j<12;j++){
          const started=performance.now();
          const endpoint=j%2?"/api/vdc/espace":"/api/vdc/dossiers/couple";
          const response=await call(endpoint,undefined,cookie);
          assert.equal(response.status,200);
          const result=await response.json();
          if(j%2){
            const visible=result.cases.map(row=>row.id==="couple"?row.id:row.title).sort();
            const expected=cookie===ruth?["Inès Martin & Noé Bernard","Inès Recette","couple"]:["couple"];
            assert.deepEqual(visible,expected);
          }else assert.equal("notes" in result,cookie===ruth);
          durations.push(performance.now()-started);
        }
      }));
      durations.sort((a,b)=>a-b);
      console.log(`Charge locale : ${clients} clients, ${durations.length} requêtes, p95 ${Math.round(durations[Math.ceil(durations.length*0.95)-1])} ms.`);
    }
  }
  const removeMemberPath="/api/vdc/equipe/retirer";
  const removedId=invitedSpace.member.id;
  assert.equal((await call(removeMemberPath,{target:removedId})).status,401);
  assert.equal((await call(removeMemberPath,{target:removedId},ruth)).status,403);
  assert.equal((await call(removeMemberPath,{target:1},leslie)).status,403);
  const stateBeforeRemoval=(await (await call("/api/vdc/espace",undefined,leslie)).json()).team;
  const previousRegularisation=stateBeforeRemoval.config.regularisation_intake;
  assert.equal((await call(reception,{kind:"regularisation",recipient:removedId,expectedRecipient:previousRegularisation},leslie)).status,200);
  assert.equal((await call("/api/vdc/inscription-interne/regularisation",{},invitedCookies)).status,403);
  assert.equal((await call("/api/vdc/equipe/organigramme",{target:removedId,assignments:[{pole:"Mariage",role:"Référent"}]},leslie)).status,200);
  const transferredRegistration=await call("/api/vdc/inscription-interne/regularisation",{
    formation:"Promotion de recette",answers:{first:"Transfert",last:"Recette",phone:"0000000000",campus:"Non",email:"transfert@example.test"},
  },invitedCookies);
  assert.equal(transferredRegistration.status,201);
  const {id:transferredId}=await transferredRegistration.json();
  assert.ok(transferredId);
  assert.equal((await call(removeMemberPath,{target:removedId},leslie)).status,200);
  assert.equal((await call(removeMemberPath,{target:removedId},leslie)).status,200);
  assert.equal((await call("/api/vdc/espace",undefined,invitedCookies)).status,401);
  assert.equal(await (await call("/api/auth/get-session",undefined,invitedCookies)).json(),null);
  assert.equal((await call(loginPath,{email:invitedEmail,password})).status,401);
  const stateAfterRemoval=(await (await call("/api/vdc/espace",undefined,leslie)).json()).team;
  assert.ok(stateAfterRemoval.people.every(person=>person.id!==removedId));
  assert.equal(stateAfterRemoval.config.regularisation_intake,1);
  assert.equal(await publicIntake(regularisationForm),true);
  const transferred=await (await call("/api/vdc/dossiers/"+transferredId,undefined,leslie)).json();
  assert.equal(transferred.ref,1);
  assert.ok(transferred.history.some(item=>item.label==="Inscription enregistrée"));
  assert.equal(transferred.history.filter(item=>item.label==="Dossier repris par le responsable après retrait du référent").length,1);
  assert.equal((await call(reception,{kind:"regularisation",recipient:removedId,expectedRecipient:1},leslie)).status,400);
  if(process.argv.includes("--restore")){
    const {verifyRestore}=await import("./verify-restore.mjs");
    verifyRestore(run,dir);
  }
  console.log("Recette Next.js réussie : Better Auth, D1, droits, décisions, jour J, délégation et inscriptions.");
}finally{
  if(server?.pid){try{process.kill(-server.pid,"SIGTERM");}catch{}}
  rmSync(dir,{recursive:true,force:true});
}
