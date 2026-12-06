import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {join} from "node:path";
import {createRequire} from "node:module";
import {chromium} from "playwright-core";
import {utils,write} from "xlsx";
import {marriageYears} from "../lib/couple-directory.ts";

const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const screenshotDir = process.env.VDC_SCREENSHOTS;

export async function verifyBrowser(base,password,readInvitation) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless:true });
  const errors = [];
  const desktop = await browser.newPage({viewport:{width:1440,height:980}});
  desktop.setDefaultTimeout(7000);
  desktop.on("pageerror",error=>errors.push(error.message));
  await desktop.addInitScript(()=>{
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      writeText:async value=>{window.copiedFormUrl=value;},
    }});
  });
  const toast=(page,name)=>page.getByRole("region",{name:"Notifications",exact:true})
    .getByRole("dialog",{name,exact:true});
  let auditedViews=0;
  const audit = async (page, name) => {
    if (screenshotDir) {
      mkdirSync(screenshotDir,{recursive:true});
      await page.screenshot({path:join(screenshotDir,name+".png"),fullPage:true});
    }
    await page.addScriptTag({path:axe});
    const violations = await page.evaluate(async ()=>(await window.axe.run({
      runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]},
    })).violations.map(({id,nodes})=>({id,nodes:nodes.map(node=>({target:node.target,html:node.html,summary:node.failureSummary}))})));
    assert.deepEqual(violations,[],name);
    const overflows=await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflows,false,name+" déborde horizontalement");
    const wrappedActions=await page.evaluate(()=>{
      const broken=[];
      for(const control of document.querySelectorAll('[data-slot="button"],[class~="group/button"],[data-slot="tabs-trigger"],a.back')){
        if(!control.getClientRects().length)continue;
        const bounds=control.getBoundingClientRect();
        const walker=document.createTreeWalker(control,NodeFilter.SHOW_TEXT);
        for(let node=walker.nextNode();node;node=walker.nextNode()){
          if(!node.textContent.trim()||node.parentElement.closest('svg,.sr-only,[aria-hidden="true"],[data-slot="setting-description"]'))continue;
          const range=document.createRange();
          range.selectNodeContents(node);
          const rects=range.getClientRects();
          if(rects.length>1||Array.from(rects).some(rect=>rect.left<bounds.left-1||rect.right>bounds.right+1)){
            broken.push(node.textContent.trim());
          }
        }
      }
      return broken;
    });
    assert.deepEqual(wrappedActions,[],name+" contient des libellés coupés");
    auditedViews++;
  };
  const checkDialogWidth=async(dialog)=>{
    const fits=await dialog.locator('[data-slot="dialog-body"]').evaluate(body=>body.scrollWidth<=body.clientWidth);
    assert.ok(fits,"Le contenu du dialogue tient dans la largeur disponible.");
  };
  const signIn=async(page,member,destination="/connexion/",secret=password)=>{
    await page.goto(base+destination);
    await page.getByLabel("Adresse e-mail").fill(typeof member==="number"?`member${member}@example.test`:member);
    assert.equal(await page.getByRole("banner").count(),0,"La page de connexion est sans en-tête.");
    await page.getByLabel("Mot de passe").fill(secret);
    if(page.viewportSize().width===320)await checkActionRows(page,1);
    await page.getByRole("button",{name:"Se connecter"}).click();
    if(destination==="/connexion/")await page.getByRole("heading",{name:"Tableau de bord",exact:true}).waitFor();
  };
  const checkActionRows=async(page,expected,scope=page)=>{
    await page.evaluate(async()=>{await document.fonts.ready;});
    const rows=await scope.locator(".actions").evaluateAll(async groups=>{
      // A sheet can be visible before its horizontal opening transition has finished.
      const transitions=new Set();
      for(const group of groups){
        for(let element=group;element;element=element.parentElement){
          for(const animation of element.getAnimations()){
            if(animation.playState==="running"&&Number.isFinite(animation.effect?.getComputedTiming().endTime)){
              transitions.add(animation.finished);
            }
          }
        }
      }
      await Promise.allSettled(transitions);
      return groups.flatMap(group=>{
        const actions=Array.from(group.children).filter(action=>action.matches("a,button")&&action.getClientRects().length);
        if(actions.length<2)return [];
        const container=group.getBoundingClientRect();
        const first=actions[0].getBoundingClientRect();
        const aligned=actions.every((action,index)=>{
          const bounds=action.getBoundingClientRect();
          const label=Array.from(action.childNodes).find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim());
          const range=document.createRange();
          range.selectNodeContents(label);
          return range.getClientRects().length===1
            &&bounds.left>=container.left-1&&bounds.right<=container.right+1&&bounds.right<=innerWidth
            &&Math.abs(bounds.top+bounds.height/2-first.top-first.height/2)<1
            &&(index===0||actions[index-1].getBoundingClientRect().right<bounds.left);
        });
        return [{aligned,labels:actions.map(action=>action.textContent.trim()),
          ...(aligned?{}:{viewport:innerWidth,container:[container.left,container.right],
            positions:actions.map(action=>{
              const {left,right,top,height}=action.getBoundingClientRect();
              return {left,right,top,height};
            })})}];
      });
    });
    const context=`${new URL(page.url()).pathname} à ${page.viewportSize().width} px`;
    assert.equal(rows.length,expected,context);
    assert.deepEqual(rows.filter(row=>!row.aligned),[],context);
  };
  const checkNames=async(page,aligned)=>{
    const last=page.locator('input[name="last"]'),first=page.locator('input[name="first"]');
    await last.waitFor();
    const [name,given]=await Promise.all([last.boundingBox(),first.boundingBox()]);
    assert.ok(aligned?Math.abs(name.y-given.y)<1&&name.x+name.width<given.x:name.y+name.height<=given.y);
  };
  const checkCenteredDialog=async(page,dialog)=>{
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute("data-slot"),"dialog-content");
    const bounds=await dialog.boundingBox();
    const {width,height}=page.viewportSize();
    assert.ok(bounds&&bounds.x>0&&bounds.y>0);
    assert.ok(Math.abs(2*bounds.x+bounds.width-width)<2);
    assert.ok(Math.abs(2*bounds.y+bounds.height-height)<2);
  };
  try {
    await signIn(desktop,2);
    await audit(desktop,"01-accueil");
    assert.deepEqual(await desktop.locator(".birthday-list li span").allTextContents(),["Leslie","Ruth"]);
    const mainNavigation=desktop.getByRole("navigation",{name:"Navigation principale"});
    const menus=["Tableau de bord","Mariage","Vie de couple","Admin et Com","Evènements","Vie du département"];
    assert.deepEqual(await mainNavigation.getByRole("link").allTextContents(),menus);
    await mainNavigation.getByRole("link",{name:"Admin et Com"}).click();
    await desktop.getByRole("heading",{name:"Formulaires",exact:true}).waitFor();
    assert.equal(await mainNavigation.getByRole("link",{name:"Admin et Com"}).getAttribute("aria-current"),"page");
    assert.equal(await desktop.getByRole("link",{name:/Aperçu du formulaire · Formation des fiancés/}).getAttribute("href"),"/inscriptions/fiances/");
    await desktop.getByRole("region",{name:"Formation des fiancés · EP1MR"}).getByText("Ouvert",{exact:true}).waitFor();
    assert.equal(await desktop.getByRole("button",{name:/Gérer les inscriptions/}).count(),0);
    for(const width of [640,768,900,1070,1440]){
      await desktop.setViewportSize({width,height:820});
      await checkActionRows(desktop,3);
    }
    await desktop.setViewportSize({width:1440,height:980});
    const publicPage=await browser.newPage();
    for(const [kind,title] of [
      ["fiances","Formation des fiancés · EP1MR"],
      ["regularisation","Régularisation · EP1MT"],
      ["enfants","Présentation des enfants"],
    ]){
      await desktop.getByRole("button",{name:`Copier le lien public · ${title}`,exact:true}).click();
      const copied=toast(desktop,"Lien local copié. Il fonctionne sur cet ordinateur.");
      await copied.getByRole("button",{name:"Fermer la notification"}).click();
      await copied.waitFor({state:"hidden"});
      const link=await desktop.evaluate(()=>window.copiedFormUrl);
      assert.equal(link,`${base}/inscriptions/${kind}/`);
      await publicPage.goto(link);
      await publicPage.getByRole("heading",{name:title,exact:true}).waitFor();
      assert.equal(await publicPage.getByRole("banner").count(),1,"Les formulaires publics gardent leur navigation.");
      await publicPage.getByRole("button",{name:"Envoyer la demande",exact:true}).waitFor();
      assert.equal(await publicPage.getByRole("button",{name:/Copier le lien public/}).count(),0);
    }
    for(const kind of ["fiances","regularisation"]){
      await publicPage.goto(base+`/inscriptions/${kind}/`);
      await checkNames(publicPage,true);
    }
    const membership=publicPage.getByRole("switch",{name:"Êtes-vous membres d’ICC ?"});
    await membership.click();
    await publicPage.getByLabel("Dans quelle ville ?").fill("Lyon");
    await membership.click();
    await publicPage.getByLabel("Dans quelle ville ?").waitFor({state:"hidden"});
    await publicPage.goto(base+"/inscriptions/enfants/");
    const publicCeremony=publicPage.getByRole("combobox",{name:"Cérémonie *"});
    await publicCeremony.click();
    assert.equal(await publicPage.getByRole("option",{name:/Ville historique/}).count(),0);
    await publicPage.getByRole("option",{name:/Lyon/}).click();
    await publicPage.getByLabel("Parent ou contact principal").fill("Famille publique de recette");
    await publicPage.getByLabel(/mail/i).fill("famille-publique@example.test");
    await publicPage.getByLabel("Prénom et nom").fill("Enfant du formulaire public");
    const publicBirth=publicPage.getByRole("textbox",{name:"Date de naissance"});
    await publicBirth.fill("2099-01-01");
    assert.match(await publicBirth.evaluate(input=>input.validationMessage),/jusqu’au/);
    await publicBirth.fill("31/02/2020");
    assert.match(await publicBirth.evaluate(input=>input.validationMessage),/JJ\/MM\/AAAA/);
    await publicBirth.fill("05042020");
    await publicPage.getByRole("button",{name:"Ouvrir le calendrier · Date de naissance"}).click();
    const birthCalendar=publicPage.getByRole("dialog",{name:"Calendrier · Date de naissance"});
    await birthCalendar.locator('button[data-day="2020-04-06"]').click();
    await birthCalendar.waitFor({state:"hidden"});
    assert.equal(await publicBirth.inputValue(),"06/04/2020");
    assert.equal(await publicPage.locator('input[type="hidden"][name="birth-0"]').inputValue(),"2020-04-06");
    await publicPage.getByRole("button",{name:"Envoyer la demande"}).click();
    await publicPage.waitForFunction(()=>document.activeElement?.textContent==="Inscription reçue"&&document.activeElement?.tagName==="H1");
    await publicPage.close();
    await checkActionRows(desktop,3);
    await desktop.locator('[data-slot="sidebar-footer"] button').click();
    await desktop.getByRole("menuitem",{name:"Paramètres"}).click();
    await desktop.getByRole("heading",{name:"Paramètres",exact:true}).waitFor();
    await desktop.getByRole("button",{name:/^Mon anniversaire/}).waitFor();
    assert.equal(await desktop.getByRole("heading",{name:"Administration de l’équipe"}).count(),0);
    await mainNavigation.getByRole("link",{name:"Tableau de bord"}).click();
    await desktop.getByRole("button",{name:"Inscrire un couple"}).click();
    await desktop.getByRole("menuitem",{name:/Formation des fiancés/}).click();
    await desktop.getByRole("heading",{name:"Formation des fiancés · EP1MR",exact:true}).waitFor();
    await desktop.getByRole("button",{name:"Retour à la liste"}).click();
    await desktop.getByRole("heading",{name:"Tableau de bord",exact:true}).waitFor();
    const sidebar = desktop.locator('[data-variant="inset"]');
    await sidebar.waitFor();
    await desktop.getByRole("button",{name:"Basculer la navigation"}).click();
    await desktop.locator('[data-variant="inset"][data-state="collapsed"]').waitFor();
    await desktop.getByRole("button",{name:"Basculer la navigation"}).click();
    await desktop.getByRole("link",{name:"Couple de recette"}).click();
    await desktop.getByRole("heading",{name:/Couple de recette/}).waitFor();
    await audit(desktop,"02-dossier");
    await desktop.getByRole("button",{name:"Modifier la fiche"}).click();
    await checkCenteredDialog(desktop,desktop.getByRole("dialog",{name:"Suivi du couple"}));
    await audit(desktop,"03-edition");
    await desktop.keyboard.press("Escape");
    await desktop.getByRole("dialog").waitFor({state:"hidden"});
    assert.equal(await desktop.getByRole("button",{name:"Modifier la fiche"}).evaluate(el=>el===document.activeElement),true);
    await mainNavigation.getByRole("link",{name:"Mariage",exact:true}).click();
    const formation=desktop.getByRole("combobox",{name:"Formation",exact:true});
    await formation.click();
    await desktop.getByRole("option",{name:"Promotion de recette",exact:true}).click();
    await desktop.waitForURL(/formationMariage=/);
    await desktop.reload();
    await formation.getByText("Promotion de recette",{exact:true}).waitFor();
    const parcoursFilter=desktop.getByRole("group",{name:"Filtrer par parcours"});
    const sampleCouple=desktop.getByRole("button",{name:/Couple de recette/});
    await parcoursFilter.getByRole("button",{name:/EP1MT/}).click();
    await sampleCouple.waitFor({state:"hidden"});
    await desktop.waitForURL(/parcours=regularisation/);
    await desktop.reload();
    await parcoursFilter.getByRole("button",{name:/EP1MT/,pressed:true}).waitFor();
    await parcoursFilter.getByRole("button",{name:/EP1MR/}).click();
    const marriageSearch=desktop.getByRole("searchbox",{name:"Rechercher un couple"});
    await marriageSearch.fill("fiances");
    await sampleCouple.waitFor();
    await marriageSearch.fill("EP1MT");
    await sampleCouple.waitFor({state:"hidden"});
    await desktop.getByRole("button",{name:"Effacer la recherche"}).click();
    await parcoursFilter.getByRole("button",{name:"Tous les parcours"}).click();
    await desktop.getByRole("button",{name:/Couple de recette/}).click();
    const caseLink=desktop.getByRole("link",{name:"Ouvrir le dossier"});
    assert.match(await caseLink.getAttribute("href"),/^\/dossiers\/couple-de-recette-\d+\/$/);
    for(const state of ["expanded","collapsed"]){
      await desktop.locator(`[data-variant="inset"][data-state="${state}"]`).waitFor();
      for(const width of [768,820,900,980,1100]){
        await desktop.setViewportSize({width,height:820});
        await desktop.waitForFunction(()=>{
          const inset=document.querySelector('[data-slot="sidebar-inset"]');
          const header=document.querySelector(".workspace-bar").getBoundingClientRect();
          const divider=document.querySelector('.workspace-bar [data-slot="separator"]').getBoundingClientRect();
          const couples=document.querySelector('section[aria-label="Couples"]');
          return document.documentElement.scrollWidth===innerWidth
            && inset.getBoundingClientRect().right<=innerWidth
            && couples.scrollWidth<=couples.clientWidth
            && Math.abs((divider.top+divider.bottom-header.top-header.bottom)/2)<1;
        },{},{timeout:1500}).catch(error=>{throw Error(`Mise en page à ${width} px, sidebar ${state}`,{cause:error});});
        if(width===900&&state==="expanded")await audit(desktop,"07-couples-intermediaire");
      }
      await desktop.getByRole("button",{name:"Basculer la navigation"}).click();
    }
    await desktop.setViewportSize({width:1440,height:980});
    await mainNavigation.getByRole("link",{name:"Vie du département",exact:true}).click();
    await desktop.getByRole("heading",{name:"Équipe",exact:true}).waitFor();
    await audit(desktop,"04-equipe");
    const mobile=await browser.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    mobile.setDefaultTimeout(7000);
    mobile.on("pageerror",error=>errors.push(error.message));
    await signIn(mobile,3);
    await mobile.getByRole("button",{name:"Basculer la navigation"}).click();
    const mobileSidebar=mobile.getByRole("dialog");
    await mobileSidebar.waitFor();
    assert.deepEqual(await mobileSidebar.getByRole("navigation").getByRole("link").allTextContents(),menus);
    await mobileSidebar.getByRole("link",{name:"Mariage",exact:true}).click();
    await mobile.getByRole("heading",{name:"Mariage",exact:true}).waitFor();
    await mobile.getByRole("dialog").waitFor({state:"hidden"});
    await mobile.getByRole("tab",{name:"Suivi des couples"}).waitFor();
    await mobile.setViewportSize({width:568,height:320});
    await mobile.getByRole("button",{name:"Basculer la navigation"}).tap();
    await mobileSidebar.locator('[data-slot="sidebar-footer"] button').scrollIntoViewIfNeeded();
    const menuHeight=await mobileSidebar.evaluate(el=>({visible:el.clientHeight,total:el.scrollHeight}));
    assert.ok(menuHeight.total>=menuHeight.visible);
    await mobileSidebar.getByRole("button",{name:"Fermer la navigation"}).tap();
    await mobileSidebar.waitFor({state:"hidden"});
    await mobile.setViewportSize({width:320,height:740});
    await mobile.getByRole("button",{name:/Couple de recette/}).tap();
    await mobile.getByRole("link",{name:"Ouvrir le dossier"}).tap();
    await mobile.getByRole("link",{name:"Liste du jour J",exact:true}).tap();
    const task=mobile.getByRole("checkbox",{name:"Prier et faire le tour du lieu",exact:true});
    const taskResponse=mobile.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/check"));
    await mobile.getByText("Prier et faire le tour du lieu",{exact:true}).tap();
    assert.equal((await taskResponse).status(),200);
    await task.and(mobile.locator('[aria-checked="true"]')).waitFor();
    await mobile.getByRole("tab",{name:"Pendant",exact:true}).tap();
    await mobile.getByRole("heading",{name:"Pendant la bénédiction"}).waitFor();
    await mobile.getByRole("tab",{name:"Pendant",selected:true}).waitFor();
    await audit(mobile,"05-jour-j");
    await mobile.goto(base+"/enfants/?vue=jour-j");
    await mobile.getByRole("heading",{name:"Pointage des enfants"}).waitFor();
    const tabList=mobile.getByRole("tablist",{name:"Vue de la cérémonie"});
    const activeTab=tabList.getByRole("tab",{selected:true});
    const pointage=mobile.getByRole("heading",{name:"Pointage des enfants"}).locator("xpath=..");
    const appel=mobile.getByRole("heading",{name:"Liste d’appel",exact:true}).locator("xpath=ancestor::*[@data-slot='card']");
    const [listBox,tabBox,firstCard,secondCard]=await Promise.all([tabList,activeTab,pointage,appel].map(locator=>locator.boundingBox()));
    assert.ok(tabBox.height>=44&&tabBox.y>=listBox.y&&tabBox.y+tabBox.height<=listBox.y+listBox.height);
    assert.ok(firstCard.y-(listBox.y+listBox.height)>=14);
    assert.ok(secondCard.y-(firstCard.y+firstCard.height)>=14);
    await audit(mobile,"11-journal-enfants-mobile");
    await mobile.emulateMedia({media:"print"});
    assert.equal(await pointage.isVisible(),false);
    assert.equal(await appel.isVisible(),true);
    await mobile.emulateMedia({media:"screen"});
    await mobile.goto(base+"/enfants/?ceremonie=presentation-b");
    await mobile.getByRole("button",{name:"Gérer les cérémonies"}).waitFor();
    assert.equal(await mobile.getByRole("button",{name:"Nouvelle cérémonie",exact:true}).isEnabled(),true);
    await checkActionRows(mobile,1);
    await mobile.getByRole("button",{name:"Inscrire une famille"}).tap();
    await mobile.getByRole("combobox",{name:"Cérémonie *"}).getByText(/Vaulx/).waitFor();
    await checkActionRows(mobile,1);
    await mobile.getByLabel("Parent ou contact principal").fill("Famille interne de recette");
    await mobile.getByLabel(/mail/i).fill("famille-interne@example.test");
    await mobile.getByLabel("Prénom et nom").fill("Enfant inscrit pour Vaulx");
    await mobile.getByRole("textbox",{name:"Date de naissance"}).fill("2020-04-05");
    await mobile.getByText(/le jour de la cérémonie · À vérifier/).waitFor();
    await mobile.getByRole("button",{name:"Enregistrer l’inscription"}).tap();
    await toast(mobile,/Inscription enregistrée/).waitFor();
    assert.equal(new URL(mobile.url()).searchParams.get("ceremonie"),"presentation-b");

    const childLead=await browser.newPage({viewport:{width:390,height:844}});
    await signIn(childLead,4);
    await childLead.getByRole("button",{name:"Basculer la navigation"}).click();
    assert.deepEqual(await childLead.getByRole("navigation",{name:"Navigation principale"}).getByRole("link").allTextContents(),["Tableau de bord","Mariage","Evènements"]);
    await childLead.getByRole("button",{name:"Fermer la navigation"}).click();
    assert.equal((await childLead.request.get(base+"/api/vdc/repertoire-couples")).status(),403);
    assert.equal((await childLead.request.get(base+"/api/vdc/repertoire-couples/suivi")).status(),403);
    await childLead.goto(base+"/repertoire-couples/");
    await childLead.getByText("Votre compte n’a pas accès à ce pôle.").waitFor();
    await childLead.goto(base+"/enfants/?ceremonie=presentation-b");
    await childLead.getByRole("link",{name:"Enfant inscrit pour Vaulx"}).waitFor();
    await childLead.goto(base+"/enfants/?ceremonie=presentation&vue=jour-j");
    const roster=childLead.locator(".print-list");
    await roster.getByText("Enfant confirmé de recette").waitFor();
    await childLead.emulateMedia({media:"print"});
    assert.equal(await roster.getByText("Enfant confirmé de recette").isVisible(),true);
    await childLead.emulateMedia({media:"screen"});
    const certificate=childLead.getByRole("checkbox",{name:"Certificat remis"});
    assert.equal(await certificate.isDisabled(),true);
    await childLead.getByRole("combobox",{name:"Présence"}).click();
    await childLead.getByRole("option",{name:"Présent",exact:true}).click();
    await certificate.click();
    const marked=childLead.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/presence"));
    await childLead.getByRole("button",{name:"Enregistrer le pointage"}).click();
    assert.equal((await marked).status(),200);
    await roster.getByText("Présent",{exact:true}).waitFor();
    await childLead.goto(base+"/");
    await childLead.getByRole("link",{name:"Enfant inscrit pour Vaulx"}).waitFor();
    assert.equal(await childLead.getByRole("link",{name:"Enfant confirmé de recette"}).count(),0);
    await childLead.close();
    await mobile.goto(base+"/inscriptions/");
    await mobile.getByRole("link",{name:"Inscrire un enfant"}).waitFor();
    await audit(mobile,"12-inscriptions-publiques");
    await mobile.goto(base+"/inscriptions/enfants/");
    await mobile.getByLabel("Parent ou contact principal").waitFor();
    await audit(mobile,"06-inscription");
    await checkActionRows(mobile,1);
    await mobile.getByRole("button",{name:"Ajouter un enfant"}).tap();
    assert.equal(await mobile.getByRole("textbox",{name:"Date de naissance"}).count(),2);
    await mobile.getByRole("button",{name:"Retirer cet enfant"}).tap();
    assert.equal(await mobile.getByRole("textbox",{name:"Date de naissance"}).count(),1);
    await mobile.goto(base+"/inscriptions/fiances/");
    const agreement=mobile.getByRole("switch",{name:/Vos parents sont-ils d’accord/});
    const agreementInput=mobile.locator('input[name="family_agreement"]');
    await agreement.waitFor();
    await checkNames(mobile,false);
    await audit(mobile,"13-formulaire-fiances");
    assert.equal(await agreementInput.inputValue(),"Non");
    assert.equal(await agreement.getAttribute("aria-checked"),"false");
    assert.equal(await mobile.getByText("Sans réponse",{exact:true}).count(),0);
    assert.equal(await mobile.getByRole("button",{name:"Non",exact:true}).count(),0);
    const switchAlignment=await mobile.getByRole("switch").evaluateAll(switches=>switches.map(toggle=>{
      const question=toggle.parentElement.querySelector("label").getBoundingClientRect();
      const bounds=toggle.getBoundingClientRect();
      return Math.abs(question.top+question.height/2-bounds.top-bounds.height/2)<1&&question.right<=bounds.left;
    }));
    assert.deepEqual(switchAlignment,Array(5).fill(true));
    await agreement.press("Space");
    assert.equal(await agreementInput.inputValue(),"Oui");
    await agreement.press("Space");
    assert.equal(await agreementInput.inputValue(),"Non");
    const duration=mobile.getByRole("group",{name:"Depuis combien de temps êtes-vous à ICC ?"});
    const amount=duration.getByRole("spinbutton",{name:"Nombre"});
    const unit=mobile.locator('input[name="since-unit"]');
    assert.equal(await amount.evaluate(input=>input.validity.valid),true);
    assert.equal(await unit.inputValue(),"années");
    await amount.fill("6");
    const durationGroup=duration.locator('[data-slot="input-group"]');
    await durationGroup.getByRole("button",{name:"Unité · Années"}).tap();
    await mobile.getByRole("menuitemradio",{name:"Années",checked:true}).waitFor();
    assert.deepEqual(await mobile.getByRole("menuitemradio").allTextContents(),["Jours","Mois","Années"]);
    await mobile.getByRole("menuitemradio",{name:"Mois",exact:true}).tap();
    await mobile.getByRole("menu").waitFor({state:"hidden"});
    assert.equal(await unit.evaluate(input=>new FormData(input.form).get(input.name)),"mois");
    const baptism=mobile.getByRole("switch",{name:"Êtes-vous baptisé par immersion ?",exact:true});
    const baptismDuration=mobile.getByRole("group",{name:"Depuis combien de temps êtes-vous baptisé ?"});
    assert.equal(await baptismDuration.isVisible(),false);
    await baptism.tap();
    await baptismDuration.getByRole("spinbutton",{name:"Nombre"}).fill("2");
    await baptism.tap();
    assert.equal(await baptismDuration.isVisible(),false);
    assert.equal(await mobile.locator('input[name="baptism-detail-amount"]').evaluate(input=>new FormData(input.form).has(input.name)),false);
    await baptism.tap();
    assert.equal(await baptismDuration.getByRole("spinbutton",{name:"Nombre"}).inputValue(),"2");
    await mobile.goto(base+"/equipe/");
    await mobile.getByRole("button",{name:"Ma photo",exact:true}).waitFor();
    const teamTabs=mobile.getByRole("tablist",{name:"Vue de l’équipe"});
    const teamRoster=mobile.getByRole("tabpanel",{name:"Membres",exact:true});
    const upcomingBirthdays=mobile.getByRole("complementary",{name:"Anniversaires à venir"});
    assert.equal(await teamTabs.getByRole("tab",{name:"Membres"}).getAttribute("aria-selected"),"true");
    assert.deepEqual(await upcomingBirthdays.locator(".birthday-list li > span").allTextContents(),["Leslie","Ruth"]);
    await audit(mobile,"26-equipe-mobile");
    const memberSearch=teamRoster.getByRole("searchbox",{name:"Rechercher un membre"});
    await memberSearch.fill("evenements");
    await teamRoster.getByText("Événements",{exact:true}).waitFor();
    assert.equal(await teamRoster.getByRole("listitem").count(),1);
    await memberSearch.fill("personne introuvable");
    await teamRoster.getByText("Aucun membre trouvé.").waitFor();
    await memberSearch.clear();
    await mobile.getByRole("button",{name:"Ma photo",exact:true}).tap();
    const photoDialog=mobile.getByRole("dialog",{name:"Ma photo"});
    await checkCenteredDialog(mobile,photoDialog);
    await audit(mobile,"08-photo-mobile");
    const png=await mobile.evaluate(()=>{
      const canvas=document.createElement("canvas");
      canvas.width=320;
      canvas.height=240;
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#244e40";
      ctx.fillRect(0,0,320,240);
      return canvas.toDataURL().split(",")[1];
    });
    const file={name:"portrait-test.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")};
    await photoDialog.getByLabel("Choisir une photo").setInputFiles(file);
    await photoDialog.getByRole("button",{name:"Enregistrer la photo"}).tap();
    await photoDialog.waitFor({state:"hidden"});
    await toast(mobile,"Photo de profil enregistrée.").waitFor();
    const photoByMember='li img[src^="/api/vdc/equipe/photo/3?"]';
    const savedPhoto=teamRoster.locator(photoByMember);
    await savedPhoto.waitFor();
    const photoUrl=await savedPhoto.getAttribute("src");
    assert.equal((await fetch(base+photoUrl)).status,401);
    await desktop.reload();
    await desktop.getByRole("tabpanel",{name:"Membres",exact:true}).locator(photoByMember).waitFor();
    await audit(desktop,"26-equipe-bureau");
    const leslieRow=desktop.getByRole("tabpanel",{name:"Membres"}).getByRole("button",{name:/^Leslie/});
    await leslieRow.click();
    const readOnlyProfile=desktop.getByRole("dialog",{name:"Leslie",exact:true});
    await readOnlyProfile.getByText("Responsable",{exact:true}).waitFor();
    assert.equal(await readOnlyProfile.getByText("member1@example.test",{exact:true}).count(),0);
    assert.equal(await readOnlyProfile.getByRole("combobox").count(),0);
    await readOnlyProfile.getByRole("button",{name:"Fermer",exact:true}).click();
    await readOnlyProfile.waitFor({state:"hidden"});
    assert.equal(await leslieRow.evaluate(button=>button===document.activeElement),true);
    const fonts=await desktop.evaluate(()=>{
      const html=document.documentElement;
      html.style.setProperty("--font-inter","initial");
      html.style.setProperty("--font-montserrat","initial");
      try{
        return [getComputedStyle(document.body).fontFamily,getComputedStyle(document.querySelector("h1")).fontFamily];
      }finally{
        html.style.removeProperty("--font-inter");
        html.style.removeProperty("--font-montserrat");
      }
    });
    assert.match(fonts[0],/^Inter/);
    assert.match(fonts[1],/^Montserrat/);
    const response=await desktop.request.get(base+photoUrl);
    assert.equal(response.headers()["content-type"],"image/jpeg");
    assert.match(response.headers()["cache-control"],/no-store/);
    await mobile.reload();
    await savedPhoto.waitFor();
    await mobile.getByRole("button",{name:"Ma photo",exact:true}).tap();
    await checkActionRows(mobile,1,photoDialog);
    await photoDialog.getByRole("button",{name:"Retirer la photo"}).tap();
    await toast(mobile,"Photo de profil retirée.").waitFor();
    await savedPhoto.waitFor({state:"detached"});
    assert.equal((await desktop.request.get(base+photoUrl)).status(),404);
    await mobile.getByRole("button",{name:"Ma photo",exact:true}).tap();
    await photoDialog.getByLabel("Choisir une photo").setInputFiles(file);
    await photoDialog.getByRole("button",{name:"Enregistrer la photo"}).tap();
    await savedPhoto.waitFor();
    assert.notEqual(await savedPhoto.getAttribute("src"),photoUrl);

    await mobile.setViewportSize({width:844,height:390});
    await teamTabs.getByRole("tab",{name:"Organigramme"}).tap();
    const organization=mobile.getByRole("tabpanel",{name:"Organigramme",exact:true});
    assert.equal(await upcomingBirthdays.isVisible(),true);
    const editOrganization=organization.getByRole("button",{name:"Modifier l’organigramme",exact:true});
    assert.equal(await editOrganization.evaluate(button=>getComputedStyle(button).minHeight),"44px");
    await editOrganization.tap();
    const editor=mobile.getByRole("dialog",{name:"Modifier l’organigramme",exact:true});
    const closeOrganization=editor.getByRole("button",{name:"Fermer",exact:true});
    assert.equal(await closeOrganization.evaluate(button=>getComputedStyle(button).minWidth),"44px");
    const findMember=editor.getByRole("searchbox",{name:"Rechercher un membre"});
    await findMember.fill("evenements");
    const candidate=editor.getByRole("button",{name:/^Événements/});
    await candidate.tap();
    const returnToMembers=editor.getByRole("button",{name:"Choisir un autre membre",exact:true});
    await returnToMembers.waitFor();
    assert.deepEqual(await returnToMembers.evaluate(button=>({
      focused:document.activeElement===button,
      scroll:button.closest('[data-slot="dialog-body"]').scrollTop,
    })),{focused:true,scroll:0});
    const coupleRole=editor.getByRole("combobox",{name:"Vie de couple",exact:true});
    await coupleRole.tap();
    await mobile.getByRole("listbox",{name:"Vie de couple",exact:true}).getByRole("option",{name:"Membre",exact:true}).tap();
    await mobile.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    await returnToMembers.tap();
    await candidate.waitFor();
    assert.equal(await candidate.evaluate(button=>document.activeElement===button),true);
    assert.equal(await findMember.inputValue(),"evenements");
    await candidate.tap();
    await coupleRole.getByText("Membre",{exact:true}).waitFor();
    await audit(mobile,"27-equipe-affectations-paysage");
    await editor.getByRole("button",{name:"Enregistrer les affectations",exact:true}).tap();
    await toast(mobile,"Affectations enregistrées.").waitFor();
    assert.equal(await mobile.locator('[data-page="team"]').getByText("Affectations enregistrées.",{exact:true}).count(),0);
    await toast(mobile,"Affectations enregistrées.").waitFor({state:"hidden",timeout:10000});
    const afterAssignment=(await (await mobile.request.get(base+"/api/vdc/espace")).json()).team.assignments;
    assert.equal(afterAssignment.find(row=>row.member_id===4&&row.pole==="Vie de couple")?.role,"Membre");
    await mobile.setViewportSize({width:320,height:740});

    await mobile.getByRole("button",{name:"Basculer la navigation"}).tap();
    await mobileSidebar.getByRole("link",{name:"Vie de couple",exact:true}).tap();
    await mobile.getByRole("tab",{name:"Répertoire",exact:true}).tap();
    await mobile.getByRole("heading",{name:"Familles",exact:true}).waitFor();
    await mobile.getByRole("navigation",{name:"Pagination du répertoire"}).waitFor();
    await checkActionRows(mobile,2);
    await mobile.getByRole("button",{name:"Ajouter un couple"}).tap();
    const coupleForm=mobile.getByRole("dialog",{name:"Ajouter un couple"});
    await coupleForm.getByLabel("Nom de famille").fill("Gârnier");
    await coupleForm.getByLabel("Prénom(s) de monsieur").fill("Marc");
    await coupleForm.getByLabel("Prénom(s) de madame").fill("Léa");
    await coupleForm.getByLabel("Prénoms des enfants").fill("Noé\nMarie");
    await coupleForm.getByRole("textbox",{name:"Date de mariage"}).fill("2018-06-12");
    await coupleForm.getByRole("button",{name:"Ajouter au répertoire"}).tap();
    const coupleRow=mobile.getByRole("row").filter({hasText:"Gârnier"});
    await coupleRow.getByText("Noé, Marie",{exact:true}).waitFor();
    await coupleRow.getByText(`${marriageYears("2018-06-12")} ans`,{exact:true}).waitFor();
    await audit(mobile,"09-repertoire-mobile");
    await coupleRow.getByRole("button",{name:/Ouvrir la fiche/}).tap();
    const edit=mobile.getByRole("dialog",{name:"Famille Gârnier"});
    await edit.getByLabel("Prénoms des enfants").fill("Noé\nMarie\nInès");
    await edit.getByRole("button",{name:"Enregistrer",exact:true}).tap();
    await coupleRow.getByText("Noé, Marie, Inès",{exact:true}).waitFor();

    await mobile.getByRole("tab",{name:"Suivi des couples"}).tap();
    await mobile.getByRole("searchbox",{name:"Rechercher un couple coach"}).fill("");
    await mobile.getByRole("button",{name:"Couples sans coach"}).tap();
    await mobile.getByRole("searchbox",{name:"Rechercher un couple",exact:true}).fill("Gârnier");
    await coupleRow.getByRole("button",{name:/Ouvrir/}).tap();
    const coaching=mobile.getByRole("dialog",{name:/Gârnier/});
    await coaching.getByLabel("Nom du couple coach").fill("Couple témoin");
    await coaching.getByRole("button",{name:"Attribuer le couple coach"}).tap();
    await coaching.getByLabel("Retour du couple coach").fill("Premier échange réalisé.");
    await coaching.getByLabel("Prochaine action").fill("Fixer le prochain rendez-vous");
    await coaching.getByRole("button",{name:"Consigner le retour"}).tap();
    await coaching.getByRole("article").getByText("Premier échange réalisé.",{exact:true}).waitFor();
    await mobile.reload();
    await mobile.getByRole("button",{name:"Couples coachs",exact:true}).tap();
    await mobile.getByRole("button",{name:/^Couple témoin/}).tap();
    await coupleRow.getByText("Fixer le prochain rendez-vous").waitFor();
    await coupleRow.getByRole("button",{name:/Ouvrir/}).tap();
    await coaching.getByRole("article").getByText("Premier échange réalisé.",{exact:true}).waitFor();
    await coaching.getByRole("button",{name:"Fermer",exact:true}).tap();
    await mobile.getByRole("tab",{name:"Répertoire",exact:true}).tap();

    await mobile.getByRole("button",{name:"Importer Excel"}).tap();
    const importer=mobile.getByRole("dialog",{name:"Importer des couples"});
    const download=mobile.waitForEvent("download");
    await importer.getByRole("button",{name:"Télécharger le modèle Excel"}).tap();
    assert.equal((await download).suggestedFilename(),"modele-repertoire-couples.xlsx");
    const book=utils.book_new();
    utils.book_append_sheet(book,utils.aoa_to_sheet([
      ["Nom de famille","Prénom(s) de monsieur","Prénom(s) de madame","Enfants","Date de mariage"],
      ["Moreau","Jean","Solène","Julien;Zoé","14/05/2012"],
      ["Garnier","Marc","Lea","Famille du fichier","12/06/2018"],
      ["Incomplet","Marc",null,null,"31/02/2020"],
    ]),"Couples");
    const mimeType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const buffer=write(book,{bookType:"xlsx",type:"buffer"});
    await importer.getByLabel("Fichier Excel").setInputFiles({name:"familles.xlsx",mimeType,buffer});
    await importer.getByText(/Ligne 4/).waitFor();
    await checkActionRows(mobile,1,importer);
    await audit(mobile,"10-import-mobile");
    await importer.getByRole("button",{name:"Importer 2 couples"}).tap();
    await importer.getByText("1 couple ajouté. 1 doublon ignoré.").waitFor();
    await importer.getByRole("button",{name:"Fermer"}).tap();
    await mobile.getByRole("searchbox",{name:"Rechercher un couple"}).fill("Solene");
    const imported=mobile.getByRole("row").filter({hasText:"Moreau"});
    await imported.getByText("Julien, Zoé",{exact:true}).waitFor();
    await imported.getByText("lundi 14 mai 2012",{exact:true}).waitFor();
    await mobile.addInitScript(()=>{
      Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
        writeText:async()=>{throw new DOMException("Denied","NotAllowedError");},
      }});
    });
    await mobile.goto(base+"/formulaires/");
    await mobile.getByRole("button",{name:/Copier le lien public · Présentation des enfants/}).tap();
    const manualLink=mobile.getByRole("textbox",{name:"Lien public",exact:true});
    await manualLink.waitFor();
    assert.equal(await manualLink.inputValue(),base+"/inscriptions/enfants/");
    await mobile.waitForFunction(()=>{
      const input=document.activeElement;
      return input instanceof HTMLInputElement&&input.selectionStart===0&&input.selectionEnd===input.value.length;
    });
    await checkActionRows(mobile,3);
    await audit(mobile,"14-formulaires-copie");
    const deepLink=await browser.newPage({viewport:{width:390,height:500}});
    await signIn(deepLink,2,"/dossiers/?id=couple&ouvrir=contact");
    const answers=deepLink.getByRole("dialog",{name:"Réponses à l’inscription"});
    await checkCenteredDialog(deepLink,answers);
    await answers.getByText(/Réponse précédente « Depuis la rentrée »/).waitFor();
    assert.equal(await answers.locator('input[name="baptism-detail-amount"]').inputValue(),"2");
    await answers.getByText(/Réponse précédente « En décembre 2021 »/).waitFor();
    await answers.locator('input[name="since-amount"]').fill("4");
    await answers.getByRole("group",{name:"Depuis combien de temps êtes-vous à ICC ?"}).getByRole("button",{name:"Unité · Années"}).click();
    await deepLink.getByRole("menuitemradio",{name:"Mois",exact:true}).click();
    await deepLink.getByRole("menu").waitFor({state:"hidden"});
    const update=deepLink.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/contact"));
    await answers.getByRole("button",{name:"Enregistrer",exact:true}).click();
    assert.equal((await update).status(),200);
    await answers.waitFor({state:"hidden"});
    const persisted=await (await deepLink.request.get(base+"/api/vdc/dossiers/couple")).json();
    assert.equal(persisted.answers.since,"4 mois");
    assert.equal(persisted.answers.partner_since,"");
    assert.equal(persisted.answers.partner_baptism,"En décembre 2021");
    await deepLink.getByRole("button",{name:"Modifier les réponses"}).click();
    await answers.waitFor();
    assert.equal(new URL(deepLink.url()).searchParams.has("id"),false);
    assert.match(new URL(deepLink.url()).pathname,/^\/dossiers\/couple-de-recette-\d+\/?$/);
    const close=answers.getByRole("button",{name:"Fermer"});
    await deepLink.waitForFunction(()=>{
      const body=document.querySelector('[role="dialog"] [data-slot="dialog-body"]');
      if(!body)return false;
      body.scrollTop=body.scrollHeight;
      return body.scrollTop>0;
    });
    const closeBox=await close.boundingBox();
    assert.ok(closeBox&&closeBox.y>=0&&closeBox.y+closeBox.height<=500);
    await close.click();
    await answers.waitFor({state:"hidden"});
    await deepLink.setViewportSize({width:320,height:740});
    await checkActionRows(deepLink,2);
    await deepLink.getByRole("button",{name:"Notes d’entretien"}).click();
    const notesDialog=deepLink.getByRole("dialog",{name:"Notes d’entretien"});
    const title="Compte rendu du dernier entretien";
    const body=[title,...Array.from({length:18},(_,i)=>`Point de suivi ${i+1}`)].join("\n");
    const composer=notesDialog.getByRole("textbox",{name:"Nouvelle note"});
    await notesDialog.getByText("Note réservée",{exact:true}).waitFor();
    await notesDialog.getByText("Suivi pastoral privé",{exact:true}).waitFor();
    await composer.fill(body);
    await notesDialog.getByRole("button",{name:"Ajouter la note"}).click();
    const recorded=notesDialog.getByRole("listitem").getByText(new RegExp(title));
    await recorded.waitFor();
    await deepLink.waitForFunction(()=>{
      const viewport=document.querySelector('[data-slot="scroll-area-viewport"]');
      return viewport&&viewport.scrollHeight>viewport.clientHeight&&viewport.scrollTop>0;
    });
    const composerBounds=await composer.boundingBox();
    assert.ok(composerBounds&&composerBounds.y+composerBounds.height<740);
    await audit(deepLink,"16-notes-entretien-mobile");
    await composer.fill("Brouillon de la prochaine note");
    await notesDialog.getByRole("button",{name:"Modifier la note 4",exact:true}).click();
    const editing=notesDialog.getByRole("textbox",{name:"Modifier la note",exact:true});
    assert.equal(await editing.inputValue(),body);
    await editing.fill("Compte rendu corrigé");
    await notesDialog.getByRole("button",{name:"Enregistrer",exact:true}).click();
    await notesDialog.getByRole("listitem").getByText("Compte rendu corrigé",{exact:true}).waitFor();
    assert.equal(await composer.inputValue(),"Brouillon de la prochaine note");
    assert.equal(await notesDialog.getByRole("listitem").count(),4);
    await notesDialog.getByRole("button",{name:"Modifier la note 1",exact:true}).click();
    await editing.fill("Première note reprise");
    const legacySaved=deepLink.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/notes"));
    await notesDialog.getByRole("button",{name:"Enregistrer",exact:true}).click();
    assert.equal((await legacySaved).status(),200);
    await notesDialog.getByRole("listitem").getByText("Première note reprise",{exact:true}).waitFor();
    await deepLink.waitForURL(url=>url.searchParams.get("ouvrir")==="note");
    await deepLink.reload();
    await notesDialog.getByText("Compte rendu corrigé",{exact:true}).waitFor();
    await notesDialog.getByText("Première note reprise",{exact:true}).waitFor();
    assert.equal(await notesDialog.getByRole("listitem").count(),4);
    await mobile.goto(base+"/dossiers/?id=couple&ouvrir=note");
    await mobile.getByRole("heading",{name:"Couple de recette",exact:true}).waitFor();
    assert.equal(await mobile.getByRole("dialog",{name:"Notes d’entretien"}).count(),0);
    assert.equal(await mobile.getByText("Compte rendu corrigé",{exact:true}).count(),0);
    await deepLink.close();
    const admin=await browser.newPage({viewport:{width:1024,height:850}});
    await signIn(admin,1);
    assert.deepEqual(await admin.getByRole("navigation",{name:"Navigation principale"}).getByRole("link").allTextContents(),menus);
    const overview=admin.getByRole("heading",{name:"Synthèse du département"}).locator("..");
    const space=await (await admin.request.get(base+"/api/vdc/espace")).json();
    const directory=await (await admin.request.get(base+"/api/vdc/repertoire-couples")).json();
    const counts=[space.cases.filter(row=>row.kind!=="enfants").length,directory.total,Object.values(space.team.intake).filter(Boolean).length,
      space.team.ceremonies.filter(row=>row.day>=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date())).length,space.team.people.length];
    assert.deepEqual(await overview.getByRole("link").allTextContents(),menus.slice(1));
    assert.deepEqual(await overview.locator("small").allTextContents().then(values=>values.map(parseFloat)),counts);
    await admin.getByRole("heading",{name:"Prochaines actions de l’équipe"}).waitFor();
    await admin.getByRole("navigation",{name:"Navigation principale"}).getByRole("link",{name:"Mariage"}).click();
    await admin.getByRole("button",{name:/Couple de recette/}).click();
    await admin.getByRole("link",{name:"Ouvrir le dossier"}).click();
    await admin.getByRole("button",{name:"Modifier la fiche",exact:true}).click();
    const directorTracking=admin.getByRole("dialog",{name:"Suivi du couple"});
    await directorTracking.getByLabel("Couple coach").fill("Coach confirmé par la responsable");
    await directorTracking.getByRole("button",{name:"Enregistrer le suivi"}).click();
    await directorTracking.waitFor({state:"hidden"});
    await admin.getByText("Coach confirmé par la responsable",{exact:true}).waitFor();
    await admin.getByRole("button",{name:"Gérer les accès"}).click();
    const directorAccess=admin.getByRole("dialog",{name:"Équipe de suivi"});
    await directorAccess.getByRole("checkbox",{name:"Camille",exact:true}).waitFor();
    assert.equal(await directorAccess.getByRole("checkbox",{name:"Ruth",exact:true}).count(),0);
    await directorAccess.getByRole("button",{name:"Fermer"}).click();
    await directorAccess.waitFor({state:"hidden"});
    await admin.getByRole("button",{name:"Notes d’entretien"}).click();
    const oversightNotes=admin.getByRole("dialog",{name:"Notes d’entretien"});
    await oversightNotes.getByText("Compte rendu corrigé",{exact:true}).waitFor();
    await oversightNotes.getByRole("button",{name:"Modifier la note 4",exact:true}).click();
    await oversightNotes.getByRole("textbox",{name:"Modifier la note",exact:true}).fill("Compte rendu complété par la responsable");
    await oversightNotes.getByRole("button",{name:"Enregistrer",exact:true}).click();
    await oversightNotes.getByRole("listitem").getByText("Compte rendu complété par la responsable",{exact:true}).waitFor();
    await oversightNotes.getByRole("textbox",{name:"Nouvelle note",exact:true}).fill("Note ajoutée par la responsable");
    const directorSaved=admin.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/notes"));
    await oversightNotes.getByRole("button",{name:"Ajouter la note",exact:true}).click();
    assert.equal((await directorSaved).status(),200);
    await oversightNotes.getByRole("listitem").getByText("Note ajoutée par la responsable",{exact:true}).waitFor();
    await admin.waitForURL(url=>url.searchParams.get("ouvrir")==="note");
    await admin.reload();
    await oversightNotes.getByText("Compte rendu complété par la responsable",{exact:true}).waitFor();
    await oversightNotes.getByText("Note ajoutée par la responsable",{exact:true}).waitFor();
    await oversightNotes.getByRole("button",{name:"Fermer"}).click();
    await oversightNotes.waitFor({state:"hidden"});
    await admin.getByRole("link",{name:"Liste du jour J",exact:true}).click();
    const teamTask=admin.getByRole("checkbox",{name:"Préparer le panier et les deux déroulés A5",exact:true});
    await teamTask.waitFor();
    await teamTask.click();
    await teamTask.and(admin.locator('[aria-checked="true"]')).waitFor();
    await admin.getByRole("navigation",{name:"Navigation principale"}).getByRole("link",{name:"Evènements"}).click();
    await admin.getByRole("link",{name:"Enfant confirmé de recette",exact:true}).waitFor();
    await admin.getByRole("tab",{name:"Liste du jour J"}).click();
    await admin.getByRole("button",{name:"Enregistrer le pointage",exact:true}).waitFor();
    await admin.locator('[data-slot="sidebar-footer"] button').click();
    for(const [name,path] of [["Formulaires","/formulaires/"],["Équipe","/equipe/"]]){
      assert.equal(await admin.getByRole("menuitem",{name,exact:true}).getAttribute("href"),path);
    }
    await admin.getByRole("menuitem",{name:"Paramètres"}).click();
    const deputySettings=admin.getByRole("button",{name:"Adjoint et délégation"});
    await deputySettings.waitFor();
    await audit(admin,"21-parametres-bureau");
    await admin.setViewportSize({width:320,height:740});
    await audit(admin,"22-parametres-responsable-mobile");
    assert.equal(await admin.getByRole("region",{name:"Administration de l’équipe"}).getByRole("button").count(),4);
    await deputySettings.click();
    const delegation=admin.getByRole("dialog",{name:"Délégation de l’organigramme"});
    await delegation.getByRole("combobox",{name:"Adjoint"}).waitFor();
    await delegation.getByRole("button",{name:"Fermer"}).click();
    await admin.getByRole("button",{name:"Réception des inscriptions"}).click();
    const reception=admin.getByRole("dialog",{name:"Réception des inscriptions"});
    await reception.getByRole("combobox",{name:"Formation des fiancés · EP1MR"}).waitFor();
    await reception.getByRole("combobox",{name:"Régularisation · EP1MT"}).waitFor();
    await checkDialogWidth(reception);
    await reception.getByRole("button",{name:"Enregistrer",exact:true}).click();
    await toast(admin,"Paramètres enregistrés.").waitFor();
    await admin.goto(base+"/formulaires/");
    const fiancesCard=admin.getByRole("region",{name:"Formation des fiancés · EP1MR"});
    const regularisationCard=admin.getByRole("region",{name:"Régularisation · EP1MT"});
    const manageFiances=fiancesCard.getByRole("button",{name:/Gérer les inscriptions/});
    const openFiances=fiancesCard.getByRole("button",{name:/Ouvrir les inscriptions/});
    const intakeEditor=admin.getByRole("dialog",{name:"Formation des fiancés · EP1MR"});
    const recipient=intakeEditor.getByRole("combobox",{name:"Référent des inscriptions"});
    await manageFiances.click();
    await recipient.waitFor();
    await admin.keyboard.press("Escape");
    await intakeEditor.waitFor({state:"hidden"});
    assert.equal(await manageFiances.evaluate(button=>button===document.activeElement),true);
    await manageFiances.click();
    await recipient.click();
    await admin.getByRole("option",{name:/fermer les inscriptions/i}).click();
    await intakeEditor.getByRole("button",{name:"Fermer les inscriptions"}).click();
    await fiancesCard.getByText("Fermé",{exact:true}).waitFor();
    await regularisationCard.getByText("Ouvert",{exact:true}).waitFor();
    await admin.getByRole("region",{name:"Présentation des enfants"}).getByText("Ouvert",{exact:true}).waitFor();
    await checkActionRows(admin,3);
    await audit(admin,"22-formulaires-responsable-mobile");
    assert.equal((await (await fetch(base+"/api/vdc/inscriptions/fiances")).json()).active,false);
    await openFiances.click();
    await checkDialogWidth(intakeEditor);
    await checkActionRows(admin,1,intakeEditor);
    await audit(admin,"22-ouvrir-formulaire-mobile");
    await recipient.click();
    await admin.getByRole("option",{name:/^Leslie/}).click();
    await intakeEditor.getByRole("button",{name:"Ouvrir les inscriptions",exact:true}).click();
    await toast(admin,"Inscriptions ouvertes. Vous pouvez partager le lien.").waitFor();
    await fiancesCard.getByText(/Référent.*Leslie/).waitFor();
    assert.equal((await (await fetch(base+"/api/vdc/inscriptions/fiances")).json()).active,true);

    const intakeTeam=(await (await admin.request.get(base+"/api/vdc/espace")).json()).team;
    const openDates=intakeTeam.ceremonies.filter(event=>event.id==="presentation"||event.id==="presentation-b");
    const writeCeremony=(event,open)=>admin.request.post(base+"/api/vdc/equipe/ceremonie",{headers:{Origin:base},data:{...event,open}});
    for(const event of openDates)assert.equal((await writeCeremony(event,false)).status(),200);
    await admin.reload();
    const childCard=admin.getByRole("region",{name:"Présentation des enfants"});
    await childCard.getByText("Fermé",{exact:true}).waitFor();
    await childCard.getByText("Aucune cérémonie à venir ouverte aux inscriptions.",{exact:true}).waitFor();
    await childCard.getByRole("link",{name:"Gérer les cérémonies"}).click();
    const returnToForms=admin.getByRole("link",{name:"Retour aux formulaires"});
    await returnToForms.waitFor();
    for(const event of openDates)assert.equal((await writeCeremony(event,true)).status(),200);
    await returnToForms.click();
    await childCard.getByText("Ouvert",{exact:true}).waitFor();
    await admin.goto(base+"/enfants/");
    const createCeremony=admin.getByRole("button",{name:"Nouvelle cérémonie",exact:true});
    await createCeremony.waitFor();
    assert.equal(await createCeremony.isEnabled(),true);
    await admin.getByRole("button",{name:"Gérer les cérémonies"}).click();
    await admin.getByRole("heading",{name:"Cérémonies passées",exact:true}).waitFor();
    await checkActionRows(admin,3);
    await admin.getByRole("button",{name:/Modifier la cérémonie/}).first().click();
    const editCeremony=admin.getByRole("dialog",{name:"Modifier la cérémonie"});
    await editCeremony.waitFor();
    await checkActionRows(admin,1,editCeremony);
    await editCeremony.getByRole("button",{name:"Annuler"}).click();
    await editCeremony.waitFor({state:"hidden"});
    await admin.getByRole("button",{name:"Présentation des enfants",exact:true}).click();
    await admin.getByRole("heading",{name:"Présentation des enfants",exact:true}).waitFor();
    await createCeremony.click();
    const newCeremony=admin.getByRole("dialog",{name:"Nouvelle cérémonie"});
    const upcomingMonth=new Date(Date.now()+42*86400000).toISOString().slice(0,7);
    const newDay=`${upcomingMonth}-12`;
    const frenchDay=`12/${upcomingMonth.slice(5)}/${upcomingMonth.slice(0,4)}`;
    await newCeremony.getByLabel("Date",{exact:true}).fill(`${upcomingMonth}-01`);
    await newCeremony.getByRole("button",{name:"Ouvrir le calendrier · Date"}).click();
    const schedulePicker=admin.getByRole("dialog",{name:"Calendrier · Date",exact:true});
    const calendarDay=schedulePicker.locator(`button[data-day="${newDay}"]`);
    await calendarDay.waitFor();
    assert.equal(await schedulePicker.getByRole("combobox").count(),2);
    const pickerBounds=await schedulePicker.boundingBox();
    assert.ok(pickerBounds.x>=0&&pickerBounds.x+pickerBounds.width<=320);
    await calendarDay.click();
    await schedulePicker.waitFor({state:"hidden"});
    assert.equal(await newCeremony.getByLabel("Date",{exact:true}).inputValue(),frenchDay);
    assert.equal(await newCeremony.locator('input[type="hidden"][name="day"]').inputValue(),newDay);
    await newCeremony.getByLabel("Lieu", {exact:true}).fill("Lyon Sud de recette");
    await newCeremony.getByText("Ouvrir les inscriptions publiques").click();
    await checkActionRows(admin,1,newCeremony);
    await newCeremony.getByRole("button",{name:"Créer la cérémonie"}).click();
    await toast(admin,"Cérémonie créée.").waitFor();
    await admin.getByRole("combobox",{name:"Cérémonie",exact:true}).getByText(/Lyon Sud de recette/).waitFor();
    await admin.getByRole("button",{name:"Gérer les cérémonies"}).click();
    await admin.waitForURL(url=>url.searchParams.get("vue")==="ceremonies");
    await admin.reload();
    const upcoming=admin.locator('[data-slot="card"]').filter({has:admin.getByRole("heading",{name:"Prochaines cérémonies"})});
    await upcoming.getByRole("link",{name:/Voir la cérémonie .* Lyon Sud de recette/}).waitFor();
    await audit(admin,"15-ceremonies-mobile");
    const publicCalendar=await browser.newPage();
    await publicCalendar.goto(base+"/inscriptions/enfants/");
    await publicCalendar.getByRole("combobox",{name:"Cérémonie *"}).click();
    await publicCalendar.getByRole("option",{name:/Lyon Sud de recette/}).waitFor();
    await publicCalendar.close();

    await desktop.goto(base+"/enfants/");
    const restrictedCreate=desktop.getByRole("button",{name:"Nouvelle cérémonie",exact:true});
    await restrictedCreate.waitFor();
    assert.equal(await restrictedCreate.isDisabled(),true);
    await desktop.getByText("Création réservée à la responsable et à l’adjoint délégué.",{exact:true}).waitFor();
    await desktop.getByRole("button",{name:"Voir les cérémonies"}).click();
    const past=desktop.locator('[data-slot="card"]').filter({has:desktop.getByRole("heading",{name:"Cérémonies passées"})});
    await past.getByRole("link",{name:/Voir la cérémonie .* Ville historique/}).click();
    await desktop.waitForURL(url=>url.searchParams.get("ceremonie")==="presentation-past");
    await desktop.getByText("Cérémonie passée",{exact:true}).waitFor();
    assert.equal(await desktop.getByRole("button",{name:"Inscrire une famille"}).count(),0);
    await desktop.getByRole("button",{name:"Voir les cérémonies"}).click();
    await past.getByRole("link",{name:/Ville historique/}).waitFor();
    assert.equal(await restrictedCreate.isDisabled(),true);
    assert.equal(await desktop.getByRole("button",{name:/Modifier la cérémonie/}).count(),0);

    const email="collaborateur-interface@example.test";
    const initialPassword="Vdc-interface-initial-2026",newPassword="Vdc-interface-nouveau-2026";
    await admin.goto(base+"/parametres/");
    await admin.getByRole("button",{name:"Créer un compte",exact:true}).click();
    const accountSheet=admin.getByRole("dialog",{name:"Créer un compte collaborateur"});
    await accountSheet.getByLabel("Adresse e-mail", {exact:true}).fill(email);
    await accountSheet.getByLabel("Mot de passe initial",{exact:true}).fill(initialPassword);
    await accountSheet.getByLabel("Nom d’affichage (facultatif)",{exact:true}).fill("Collaboration interface");
    await audit(admin,"17-compte-collaborateur-mobile");
    await accountSheet.getByRole("button",{name:"Créer le compte",exact:true}).click();
    await toast(admin,"Compte collaborateur créé.").waitFor();

    await admin.getByRole("button",{name:/^Décisions pastorales/}).click();
    const permissions=admin.getByRole("dialog",{name:"Droits des collaborateurs"});
    await audit(admin,"23-habilitations-sans-selection");
    await permissions.getByRole("combobox",{name:"Collaborateur"}).click();
    await admin.getByRole("listbox",{name:"Collaborateur"}).waitFor();
    await admin.getByRole("option",{name:`Collaboration interface · ${email}`,exact:true}).click();
    await admin.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    const pastoral=permissions.getByRole("switch",{name:"Consigner les décisions pastorales",exact:true});
    await pastoral.waitFor();
    assert.equal(await pastoral.getAttribute("aria-checked"),"false");
    await pastoral.click();
    await checkDialogWidth(permissions);
    await audit(admin,"19-habilitations-mobile");
    await permissions.getByRole("button",{name:"Enregistrer l’habilitation",exact:true}).click();
    await toast(admin,"Habilitation enregistrée.").waitFor();
    await admin.getByRole("button",{name:"Réception des inscriptions"}).click();
    const chooseRecipient=async(label,name)=>{
      await reception.getByRole("combobox",{name:label,exact:true}).click();
      const options=admin.getByRole("listbox",{name:label,exact:true});
      await options.getByRole("option",{name,exact:true}).click();
      await admin.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    };
    const eventsAccount="Événements · member4@example.test";
    await chooseRecipient("Formation des fiancés · EP1MR",eventsAccount);
    await chooseRecipient("Régularisation · EP1MT",`Collaboration interface · ${email}`);
    await chooseRecipient("Présentation des enfants",eventsAccount);
    await reception.getByRole("button",{name:"Enregistrer",exact:true}).click();
    await toast(admin,"Paramètres enregistrés.").waitFor();
    const teamData=(await (await admin.request.get(base+"/api/vdc/espace")).json()).team;
    const regularisationRefId=teamData.people.find(person=>person.email===email).id;
    assert.equal(teamData.config.fiances_intake,4);
    assert.equal(teamData.config.regularisation_intake,regularisationRefId);
    assert.equal(teamData.config.child_intake,4);
    const submitIntake=(kind,answers)=>fetch(base+"/api/vdc/inscriptions/"+kind,{
      method:"POST",headers:{Origin:base,"Content-Type":"application/json"},
      body:JSON.stringify({answers,formation:"Promotion de recette"}),
    });
    const fiances=await submitIntake("fiances",{
      first:"Réception",last:"EP1MR",campus:"Lyon",partner:"Partenaire de recette",partner_campus:"Lyon",
      baptism:"Non",partner_baptism:"Non",family_agreement:"Non",ministry:"Non",address:"Lyon",
      phone:"0000000000",email:"fiances-reception@example.test",
    });
    assert.equal(fiances.status,201,await fiances.text());
    const regularisation=await submitIntake("regularisation",{
      first:"Réception",last:"EP1MT",phone:"0000000000",campus:"Non",email:"regularisation-reception@example.test",
    });
    assert.equal(regularisation.status,201,await regularisation.text());

    const fiancesReferent=await browser.newPage();
    await signIn(fiancesReferent,4);
    const fiancesCases=(await (await fiancesReferent.request.get(base+"/api/vdc/espace")).json()).cases;
    assert.equal(fiancesCases.find(row=>row.title==="Réception EP1MR & Partenaire de recette")?.ref,4);
    assert.ok(!fiancesCases.some(row=>row.title==="Réception EP1MT"));
    await fiancesReferent.close();

    const collaborator=await browser.newPage({viewport:{width:320,height:740}});
    await signIn(collaborator,email,"/connexion/",initialPassword);
    const memberSpace=await (await collaborator.request.get(base+"/api/vdc/espace")).json();
    assert.deepEqual(memberSpace.access,[]);
    assert.equal(await collaborator.getByRole("heading",{name:"Synthèse du département"}).count(),0);
    await collaborator.getByRole("button",{name:"Basculer la navigation"}).click();
    assert.deepEqual(await collaborator.getByRole("dialog").getByRole("navigation").getByRole("link").allTextContents(),["Tableau de bord"]);
    await collaborator.getByRole("button",{name:"Fermer la navigation"}).click();
    assert.deepEqual(memberSpace.cases,[]);
    const granted=await admin.request.post(base+"/api/vdc/equipe/organigramme",{headers:{Origin:base},data:{
      target:regularisationRefId,assignments:[{pole:"Mariage",role:"Membre"}],
    }});
    assert.equal(granted.status(),200);
    await collaborator.reload();
    await collaborator.getByRole("button",{name:"Basculer la navigation"}).click();
    assert.deepEqual(await collaborator.getByRole("dialog").getByRole("navigation").getByRole("link").allTextContents(),["Tableau de bord","Mariage"]);
    await collaborator.getByRole("button",{name:"Fermer la navigation"}).click();
    const collaboratorCases=(await (await collaborator.request.get(base+"/api/vdc/espace")).json()).cases;
    const receivedCase=collaboratorCases.find(row=>row.title==="Réception EP1MT");
    assert.equal(receivedCase?.ref,regularisationRefId);
    assert.ok(!collaboratorCases.some(row=>row.title==="Réception EP1MR & Partenaire de recette"));
    const receivedDetail=await (await collaborator.request.get(base+"/api/vdc/dossiers/"+receivedCase.id)).json();
    assert.equal(receivedDetail.pastoral,true);
    await collaborator.goto(base+"/parametres/");
    const changePassword=collaborator.getByRole("button",{name:"Changer le mot de passe",exact:true});
    await changePassword.waitFor();
    assert.equal(await collaborator.getByRole("button",{name:"Créer un compte",exact:true}).count(),0);
    assert.equal(await collaborator.getByRole("button",{name:/^Décisions pastorales/}).count(),0);
    await audit(collaborator,"24-parametres-collaborateur-mobile");
    const changePhoto=collaborator.getByRole("button",{name:/^Photo de profil/});
    assert.equal(await changePhoto.count(),0);
    const currentRights=(await (await collaborator.request.get(base+"/api/vdc/espace")).json()).permissions;
    const grantPhoto=await admin.request.post(base+"/api/vdc/equipe/permissions",{
      headers:{Origin:base},data:{target:regularisationRefId,permissions:[...currentRights,"photoShortcut"]},
    });
    assert.equal(grantPhoto.status(),200);
    await collaborator.reload();
    await changePhoto.click();
    const profilePhoto=collaborator.getByRole("dialog",{name:"Photo de profil",exact:true});
    await profilePhoto.getByLabel("Choisir une photo").setInputFiles(file);
    await profilePhoto.getByRole("button",{name:"Enregistrer la photo"}).click();
    await changePhoto.locator("img").waitFor();
    assert.equal(new URL(collaborator.url()).pathname,"/parametres/");
    const birthdaySetting=collaborator.getByRole("button",{name:/^Mon anniversaire/});
    await birthdaySetting.click();
    const birthdayDialog=collaborator.getByRole("dialog",{name:"Mon anniversaire",exact:true});
    await birthdayDialog.getByRole("combobox",{name:"Mois",exact:true}).click();
    await collaborator.getByRole("listbox",{name:"Mois",exact:true}).getByRole("option",{name:"février",exact:true}).click();
    await collaborator.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    await birthdayDialog.getByRole("combobox",{name:"Jour",exact:true}).click();
    const days=collaborator.getByRole("listbox",{name:"Jour",exact:true});
    await days.getByRole("option",{name:"29",exact:true}).waitFor({state:"attached"});
    assert.equal(await days.getByRole("option",{name:/^3[01]$/}).count(),0);
    await collaborator.keyboard.press("Escape");
    await collaborator.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    for(const [label,value] of [["Jour","5"],["Mois","mars"]]){
      await birthdayDialog.getByRole("combobox",{name:label,exact:true}).click();
      await collaborator.getByRole("listbox",{name:label,exact:true}).getByRole("option",{name:value,exact:true}).click();
      await collaborator.locator('[data-slot="select-content"]:visible').waitFor({state:"hidden"});
    }
    await birthdayDialog.getByRole("button",{name:"Enregistrer l’anniversaire",exact:true}).click();
    await birthdaySetting.getByText("5 mars · Privé",{exact:true}).waitFor();
    assert.equal(new URL(collaborator.url()).pathname,"/parametres/");
    await collaborator.getByRole("button",{name:/^Modifier mon nom/}).click();
    const nameSheet=collaborator.getByRole("dialog",{name:"Modifier mon nom"});
    const nameField=nameSheet.getByRole("textbox",{name:"Nom d’affichage"});
    assert.equal(await nameField.inputValue(),"Collaboration interface");
    const newName="Émilie de Recette";
    await nameField.fill(newName);
    await audit(collaborator,"20-nom-affichage-mobile");
    await nameSheet.getByRole("button",{name:"Enregistrer mon nom",exact:true}).click();
    await toast(collaborator,"Nom modifié.").waitFor();
    await collaborator.getByRole("region",{name:"Mon compte"}).getByText(newName,{exact:true}).waitFor();
    const renamedDetail=await (await collaborator.request.get(base+"/api/vdc/dossiers/"+receivedCase.id)).json();
    assert.equal(renamedDetail.ref_name,newName);
    await changePassword.click();
    const passwordSheet=collaborator.getByRole("dialog",{name:"Changer le mot de passe"});
    await passwordSheet.getByLabel("Mot de passe actuel",{exact:true}).fill(initialPassword);
    await passwordSheet.getByLabel("Nouveau mot de passe",{exact:true}).fill(newPassword);
    const confirmation=passwordSheet.getByLabel("Confirmer le nouveau mot de passe",{exact:true});
    await confirmation.fill(initialPassword);
    await audit(collaborator,"18-mot-de-passe-mobile");
    const savePassword=passwordSheet.getByRole("button",{name:"Enregistrer le mot de passe",exact:true});
    await savePassword.click();
    await passwordSheet.getByRole("alert").getByText("Les nouveaux mots de passe ne correspondent pas.",{exact:true}).waitFor();
    await audit(collaborator,"25-erreur-mot-de-passe-mobile");
    await confirmation.fill(newPassword);
    await savePassword.click();
    await toast(collaborator,"Mot de passe modifié.").waitFor();
    await collaborator.goto(base+"/");
    await collaborator.getByRole("heading",{name:"Tableau de bord",exact:true}).waitFor();
    await collaborator.close();
    const freshLogin=await browser.newPage();
    await signIn(freshLogin,email,"/connexion/",newPassword);
    await freshLogin.close();
    assert.deepEqual(errors,[]);
    await admin.goto(base+"/equipe/");
    const inviteMember=admin.getByRole("button",{name:"Inviter un membre",exact:true});
    await inviteMember.waitFor();
    await admin.setViewportSize({width:1440,height:980});
    await audit(admin,"26-equipe-responsable-bureau");
    await admin.setViewportSize({width:320,height:740});
    await audit(admin,"26-equipe-responsable-mobile");
    const administratorRoster=admin.getByRole("tabpanel",{name:"Membres"});
    const eventMember=administratorRoster.getByRole("button",{name:/^Événements/});
    await eventMember.click();
    const memberProfile=admin.getByRole("dialog",{name:"Événements",exact:true});
    await memberProfile.getByText("member4@example.test",{exact:true}).waitFor();
    await memberProfile.getByRole("combobox",{name:"Vie de couple",exact:true}).click();
    await admin.getByRole("option",{name:"Membre",exact:true}).click();
    await memberProfile.getByRole("button",{name:"Enregistrer les affectations"}).click();
    await memberProfile.waitFor({state:"hidden"});
    await toast(admin,"Affectations enregistrées.").waitFor();
    const updatedTeam=(await (await admin.request.get(base+"/api/vdc/espace")).json()).team;
    assert.ok(updatedTeam.assignments.some(row=>row.member_id===4&&row.pole==="Vie de couple"&&row.role==="Membre"));
    assert.equal(await eventMember.evaluate(button=>button===document.activeElement),true);
    const adminTabs=admin.getByRole("tablist",{name:"Vue de l’équipe"});
    const roleTab=adminTabs.getByRole("tab",{name:"Organigramme"});
    await adminTabs.getByRole("tab",{name:"Membres"}).focus();
    await admin.keyboard.press("ArrowRight");
    await admin.keyboard.press("Enter");
    await admin.getByRole("tabpanel",{name:"Organigramme"}).waitFor();
    assert.equal(await roleTab.getAttribute("aria-selected"),"true");
    await inviteMember.click();
    const invitationDialog=admin.getByRole("dialog",{name:"Inviter un membre"});
    const invitedAddress="invite-navigateur@example.test";
    await invitationDialog.getByLabel("Adresse e-mail").fill(invitedAddress);
    await invitationDialog.getByRole("button",{name:"Envoyer l’invitation"}).click();
    await toast(admin,"Invitation envoyée.").waitFor();
    const invitedPage=await browser.newPage({viewport:{width:320,height:740}});
    await invitedPage.goto(readInvitation(invitedAddress).href);
    await invitedPage.getByLabel("Mot de passe",{exact:true}).fill(password);
    await invitedPage.getByLabel("Confirmer le mot de passe",{exact:true}).fill(password);
    await invitedPage.getByRole("button",{name:"Créer mon compte"}).click();
    await invitedPage.waitForURL(base+"/");
    const invitedSession=await (await invitedPage.request.get(base+"/api/auth/get-session")).json();
    assert.equal(invitedSession.user.email,invitedAddress);
    await admin.reload();
    await admin.getByRole("tab",{name:"Membres",exact:true}).click();
    const invitedRosterRow=administratorRoster.getByRole("button",{name:"invite-navigateur",exact:true});
    await invitedRosterRow.click();
    const invitedProfile=admin.getByRole("dialog",{name:"invite-navigateur",exact:true});
    const savePermissions=async()=>{
      await invitedProfile.getByRole("button",{name:"Enregistrer les accès"}).click();
      await invitedProfile.waitFor({state:"hidden"});
      await invitedPage.reload();
    };
    await invitedProfile.getByLabel("Formulaires",{exact:true}).check();
    await invitedProfile.getByLabel("Équipe",{exact:true}).check();
    await savePermissions();
    await invitedPage.setViewportSize({width:1280,height:800});
    await invitedPage.getByRole("heading",{name:"Tableau de bord",exact:true}).waitFor();
    const navigation=invitedPage.getByRole("navigation",{name:"Navigation principale"});
    assert.deepEqual(await navigation.getByRole("link").allTextContents(),["Tableau de bord"]);
    const accountMenu=invitedPage.locator('[data-slot="sidebar-footer"] button');
    await accountMenu.click();
    await invitedPage.getByRole("menuitem",{name:"Formulaires",exact:true}).click();
    await invitedPage.getByRole("heading",{name:"Formulaires",exact:true}).waitFor();
    await accountMenu.click();
    await invitedPage.getByRole("menuitem",{name:"Équipe",exact:true}).click();
    await invitedPage.getByRole("tab",{name:"Membres",exact:true}).waitFor();
    await invitedRosterRow.click();
    for(const label of ["Formulaires","Équipe"])await invitedProfile.getByRole("checkbox",{name:label,exact:true}).uncheck();
    for(const label of ["Admin et Com","Vie du département"])await invitedProfile.getByRole("checkbox",{name:label,exact:true}).check();
    await savePermissions();
    await invitedPage.getByText("Votre compte n’a pas accès à ce pôle.").waitFor();
    await navigation.getByRole("link",{name:"Admin et Com"}).click();
    await invitedPage.getByRole("heading",{name:"Admin et Com",exact:true}).waitFor();
    await navigation.getByRole("link",{name:"Vie du département"}).click();
    await invitedPage.getByRole("heading",{name:"Vie du département",exact:true}).waitFor();
    await accountMenu.click();
    for(const name of ["Équipe","Formulaires"])assert.equal(await invitedPage.getByRole("menuitem",{name,exact:true}).count(),0);
    const denied=await invitedPage.request.post(base+"/api/vdc/equipe/permissions",{headers:{Origin:base},data:{target:invitedSession.user.id,permissions:[]}});
    assert.equal(denied.status(),403);
    await invitedRosterRow.click();
    await invitedProfile.getByRole("button",{name:"Retirer de l’équipe",exact:true}).click();
    const removalDialog=admin.getByRole("dialog",{name:"Retirer invite-navigateur de l’équipe"});
    await removalDialog.getByRole("button",{name:"Annuler",exact:true}).click();
    await invitedProfile.getByRole("button",{name:"Retirer de l’équipe",exact:true}).click();
    await removalDialog.getByRole("button",{name:"Confirmer le retrait",exact:true}).click();
    await toast(admin,"Membre retiré de l’équipe.").waitFor();
    await invitedRosterRow.waitFor({state:"detached"});
    assert.equal((await invitedPage.request.get(base+"/api/vdc/espace")).status(),401);
    await invitedPage.close();
    console.log(`Navigateur : navigation, droits, inscriptions, cérémonies, notes, pointage, impression, comptes et habilitations. Aucun écart axe sur ${auditedViews} vues.`);
  } catch(error) {
    if(screenshotDir)for(const [i,page] of browser.contexts().flatMap(context=>context.pages()).entries()){
      await page.screenshot({path:join(screenshotDir,`echec-${i}.png`),fullPage:true}).catch(()=>{});
    }
    throw error;
  } finally { await browser.close(); }
}
