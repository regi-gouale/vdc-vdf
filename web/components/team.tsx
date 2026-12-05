"use client";
import {useId,useRef,useState,type ReactNode} from "react";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconCake,IconCamera,IconChevronRight,IconInbox,IconLock,IconShieldCheck,IconSitemap,IconUser,IconUserPlus} from "@tabler/icons-react";
import {addMonths,format,getDaysInMonth,isValid,parse} from "date-fns";
import {fr} from "date-fns/locale/fr";
import {permissionKeys,permissionLabels,type Permission} from "@/lib/workspace-access";
import {api} from "@/lib/api";
import type {Member} from "@/lib/types";
import {DataForm,Field,FormSelect,text} from "./forms";
import {Checkbox} from "./ui/checkbox";
import {notifySuccess} from "./ui/toast";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Tabs,TabsContent,TabsList,TabsTrigger} from "./ui/tabs";
import {EditorDialog} from "./editor-dialog";
import {CollaboratorAccountDialog,InviteMemberDialog,PasswordChangeDialog,ProfileNameDialog,TeamPermissionsDialog,teamAccountLabel} from "./account-settings";
import {MemberAvatar} from "./member-avatar";
import {ProfilePhotoEditor} from "./profile-photo-editor";
import {MemberDetails,TeamOrganization,OrganizationEditor} from "./team-organization";
import {TeamRoster} from "./team-roster";
import {BirthdayList,type TeamData} from "./workspace";

const administrationPanels=["delegation","reception"] as const;
type AdministrationPanel=(typeof administrationPanels)[number];
type SettingsPanel=AdministrationPanel|"nom"|"photo"|"anniversaire"|"mot-de-passe"|"compte"|"habilitation";
type Panel="anniversaire"|"organigramme"|"photo"|"inviter"|AdministrationPanel;
const birthdayReference=new Date(2000,0,1);
const emptyDateOption={value:"",label:"Choisir…"};
const dayOptions=[emptyDateOption,...Array.from({length:31},(_,i)=>({value:String(i+1),label:String(i+1)}))];
const monthOptions=[emptyDateOption,...Array.from({length:12},(_,i)=>({
  value:String(i+1),label:format(addMonths(birthdayReference,i),"LLLL",{locale:fr}),
}))];
const closedIntake={value:"",label:"Inscriptions fermées"};
const teamViews=["membres","organigramme"] as const;

function birthdayText(day:number|null,month:number|null){
  if(!day||!month)return "";
  const date=parse(`${day}/${month}`,"d/M",birthdayReference);
  return isValid(date)?format(date,"d MMMM",{locale:fr}):"";
}

function BirthdayEditor({member,saved}:{member:Member;saved:()=>Promise<void>}){
  const [day,setDay]=useState(member.birth_day);
  const [month,setMonth]=useState(member.birth_month);
  const [share,setShare]=useState(!!member.show_birthday);
  const birthday=birthdayText(day,month);
  const monthDays=month?getDaysInMonth(addMonths(birthdayReference,month-1)):31;
  return <DataForm label="Enregistrer l’anniversaire" onSubmit={async()=>{
    await api("/equipe/anniversaire",{day,month,share});
    await saved();
  }}>
    <div className="form-grid">
      <Field label="Mois"><FormSelect name="month" value={String(month??"")} required={!!day||share} onValueChange={value=>{
        const next=Number(value)||null;
        setMonth(next);
        if(next&&day&&day>getDaysInMonth(addMonths(birthdayReference,next-1)))setDay(null);
      }} options={monthOptions}/></Field>
      <Field label="Jour"><FormSelect name="day" value={String(day??"")} required={!!month||share}
        onValueChange={value=>setDay(Number(value)||null)} options={dayOptions.slice(0,monthDays+1)}/></Field>
    </div>
    <label className="radio-line"><Checkbox checked={share} onCheckedChange={setShare}/>Partager le jour et le mois avec l’équipe</label>
    {share&&birthday&&<p className="notice"><strong>Aperçu pour l’équipe</strong><br/>{member.name} · {birthday}</p>}
  </DataForm>;
}

export function Team({data,member,refresh,canEditPhoto}:{canEditPhoto:boolean;data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<Panel>(["anniversaire","organigramme","photo","inviter",...administrationPanels]));
  const [view,setView]=useQueryState("vue",parseAsStringEnum([...teamViews]).withDefault("membres"));
  const [selectedMember,setSelectedMember]=useState<number>();
  const [confirmRemoval,setConfirmRemoval]=useState(false);
  const memberTrigger=useRef<HTMLButtonElement>(null);
  const inviteTrigger=useRef<HTMLButtonElement>(null);
  const closeMember=()=>{
    setSelectedMember(undefined);
    setConfirmRemoval(false);
    requestAnimationFrame(()=>memberTrigger.current?.focus());
  };
  const selectedPerson=data.people.find(person=>person.id===selectedMember);
  const profile=data.people.find(p=>p.id===member.id);
  const people=[...data.people].sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  const finish=async(status:string)=>{
    await refresh().catch(()=>{status+=" Actualisez la page pour voir vos changements.";});
    await setPanel(null);
    notifySuccess(status);
  };
  const visible=panel==="photo"&&canEditPhoto&&profile||panel==="anniversaire"||panel==="organigramme"&&data.manage;
  const heading=panel==="photo"?"Ma photo":panel==="anniversaire"?"Mon anniversaire":"Modifier l’organigramme";
  return <div data-page="team" className="grid w-full min-w-0 gap-6 sm:gap-8">
    <header className="page-heading">
      <h1>Équipe</h1>
      {!!member.director&&<Button ref={inviteTrigger} className="min-h-11" onClick={()=>void setPanel("inviter")}><IconUserPlus aria-hidden/> Inviter un membre</Button>}
    </header>
    <div className="grid w-full max-w-4xl min-w-0 items-start gap-8">
      <Tabs value={view} onValueChange={value=>void setView(value==="organigramme"?value:"membres")}>
        <TabsList aria-label="Vue de l’équipe" variant="line" className="w-full justify-start border-b border-border p-0 pb-1">
          <TabsTrigger value="membres" className="min-h-11 flex-none px-3">Membres</TabsTrigger>
          <TabsTrigger value="organigramme" className="min-h-11 flex-none px-3">Organigramme</TabsTrigger>
        </TabsList>
        <TabsContent value="membres" keepMounted className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {people.length>1&&<p className="mr-auto text-sm text-muted-foreground">{people.length} membres</p>}
            {canEditPhoto&&<Button variant="ghost" className="min-h-11 px-2" onClick={()=>void setPanel("photo")}><IconCamera aria-hidden/> Ma photo</Button>}
          </div>
          <TeamRoster people={people} choose={(id,button)=>{
            memberTrigger.current=button;
            setConfirmRemoval(false);
            setSelectedMember(id);
          }}/>
        </TabsContent>
        <TabsContent value="organigramme" className="space-y-3">
          {data.manage&&<Button variant="outline" className="min-h-11" onClick={()=>void setPanel("organigramme")}>Modifier l’organigramme</Button>}
          <TeamOrganization people={people} assignments={data.assignments}/>
        </TabsContent>
      </Tabs>
      <aside aria-labelledby="team-birthdays-title" className="grid min-w-0 gap-3 border-t border-border pt-5">
        <h2 id="team-birthdays-title">Anniversaires à venir</h2>
        {!!data.birthdays.length&&<p className="footnote">Aujourd’hui et les 29 prochains jours</p>}
        <BirthdayList birthdays={data.birthdays} highlightToday/>
        <Button variant="ghost" className="min-h-11 w-fit px-2" onClick={()=>void setPanel("anniversaire")}><IconCake aria-hidden/> Modifier mon anniversaire</Button>
      </aside>
    </div>
    {selectedPerson&&<EditorDialog title={confirmRemoval?`Retirer ${selectedPerson.name} de l’équipe`:selectedPerson.name}
      description={confirmRemoval?"Son accès sera coupé et ses sessions seront fermées.":"Fiche membre"} close={closeMember}>
      {confirmRemoval?<DataForm label="Confirmer le retrait" pendingLabel="Retrait…" submitVariant="destructive"
        secondaryAction={<Button autoFocus type="button" variant="outline" onClick={()=>setConfirmRemoval(false)}>Annuler</Button>}
        onSubmit={async()=>{
          await api("/equipe/retirer",{target:selectedPerson.id});
          await finish("Membre retiré de l’équipe.");
          setSelectedMember(undefined);
          setConfirmRemoval(false);
          requestAnimationFrame(()=>inviteTrigger.current?.focus());
        }}>
        <p>Les dossiers et formulaires confiés à ce membre seront repris par le responsable. L’historique des dossiers sera conservé.</p>
      </DataForm>:<div className="grid gap-5">
        <MemberDetails person={selectedPerson} assignments={data.assignments} canManage={data.manage}
          saved={async()=>{await finish("Affectations enregistrées.");closeMember();}}/>
        {!!member.director&&!selectedPerson.director&&<DataForm label="Enregistrer les accès" onSubmit={async form=>{
          await api("/equipe/permissions",{target:selectedPerson.id,permissions:permissionKeys.filter(key=>form.has(key))});
          await finish("Accès enregistrés.");closeMember();
        }}>
          {["Menus de l’espace de travail","Accès du compte"].map((legend,index)=><fieldset key={legend} className="grid gap-2">
            <legend className="mb-2 font-semibold">{legend}</legend>
            {permissionKeys.filter(key=>Number(key.endsWith("Shortcut"))===index).map(key=><label key={key} className="flex items-center gap-2">
              <input type="checkbox" name={key} defaultChecked={selectedPerson.permissions?.includes(key)}/>{permissionLabels[key]}
            </label>)}
          </fieldset>)}
        </DataForm>}
        {!!member.director&&!selectedPerson.director&&<div className="border-t pt-4">
          <Button type="button" variant="outline" className="min-h-11 text-destructive hover:text-destructive"
            onClick={()=>setConfirmRemoval(true)}>Retirer de l’équipe</Button>
        </div>}
      </div>}
    </EditorDialog>}
    {panel&&visible&&<EditorDialog title={heading} description={panel==="photo"||panel==="anniversaire"?member.name:"Équipe"} close={()=>void setPanel(null)}>
      {panel==="photo"&&profile&&<ProfilePhotoEditor person={profile} saved={finish}/>}
      {panel==="anniversaire"&&<BirthdayEditor member={member} saved={()=>finish("Anniversaire enregistré.")}/>}
      {panel==="organigramme"&&<OrganizationEditor people={people} assignments={data.assignments}
        saved={()=>finish("Affectations enregistrées.")}/>}
    </EditorDialog>}
    {!!member.director&&panel==="inviter"&&<InviteMemberDialog close={()=>void setPanel(null)} saved={async()=>{
      await setPanel(null);
      notifySuccess("Invitation envoyée.");
    }}/>}
    {!!member.director&&(panel==="delegation"||panel==="reception")&&
      <AdministrationDialog panel={panel} data={data} save={()=>finish("Paramètres enregistrés.")} close={()=>void setPanel(null)}/>}
  </div>;
}

export function TeamSettings({data,member,refresh,permissions}:{permissions:Permission[];data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const canEditPhoto=permissions.includes("photoShortcut");
  const canEditSettings=permissions.includes("settingsShortcut");
  const [requestedPanel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<SettingsPanel>(["nom","photo","anniversaire","mot-de-passe","compte","habilitation",...administrationPanels]));
  const panel=(requestedPanel==="photo"?canEditPhoto:canEditSettings)?requestedPanel:null;
  const close=()=>void setPanel(null);
  const finish=async(message:string,reload=true)=>{
    if(!panel)return;
    if(reload)await refresh().catch(()=>{message+=" Actualisez la page pour voir vos changements.";});
    await setPanel(null);
    notifySuccess(message);
  };
  const profile=data.people.find(person=>person.id===member.id)??{...member,photo_version:null};
  const birthday=birthdayText(member.birth_day,member.birth_month);
  const deputy=data.people.find(person=>person.deputy);
  const pastoralCount=data.people.filter(person=>person.pastoral&&!person.director).length;
  const openForms=Object.values(data.intake).filter(Boolean).length;
  const row=(key:SettingsPanel,title:string,icon:ReactNode,value?:string)=><SettingsRow
    title={title} icon={icon} value={value} open={()=>void setPanel(key)}/>;

  return <div className="grid w-full max-w-3xl gap-7" data-page="settings">
    <h1>Paramètres</h1>
    <SettingsGroup title="Mon compte">
      {canEditSettings&&row("nom","Modifier mon nom",<IconUser/>,member.name)}
      {canEditPhoto&&row("photo","Photo de profil",<MemberAvatar person={profile} className="size-6"/>,profile.photo_version?"Photo ajoutée":"Aucune photo")}
      {canEditSettings&&row("anniversaire","Mon anniversaire",<IconCake/>,birthday?`${birthday} · ${member.show_birthday?"Partagé":"Privé"}`:"À renseigner")}
      {canEditSettings&&row("mot-de-passe","Changer le mot de passe",<IconLock/>)}
    </SettingsGroup>
    {!!member.director&&<SettingsGroup title="Administration de l’équipe">
      {row("reception","Réception des inscriptions",<IconInbox/>,`${openForms}/3 formulaires ouverts`)}
      {row("compte","Créer un compte",<IconUserPlus/>)}
      {row("habilitation","Droits des collaborateurs",<IconShieldCheck/>,pastoralCount
        ?`${pastoralCount} ${pastoralCount===1?"compte habilité":"comptes habilités"} aux décisions pastorales`:"Aucun droit pastoral attribué")}
      {row("delegation","Adjoint et délégation",<IconSitemap/>,deputy
        ?`${deputy.name} · ${data.config?.delegate?"Organigramme délégué":"Lecture seule"}`:"Aucun adjoint désigné")}
    </SettingsGroup>}
    {panel==="nom"&&<ProfileNameDialog name={member.name} close={close} saved={()=>finish("Nom modifié.")}/>}
    {panel==="photo"&&<EditorDialog title="Photo de profil" description="Mon compte" close={close}>
      <ProfilePhotoEditor person={profile} saved={finish}/>
    </EditorDialog>}
    {panel==="anniversaire"&&<EditorDialog title="Mon anniversaire" description="Mon compte" close={close}>
      <BirthdayEditor member={member} saved={()=>finish("Anniversaire enregistré.")}/>
    </EditorDialog>}
    {panel==="mot-de-passe"&&<PasswordChangeDialog close={close} saved={()=>finish("Mot de passe modifié.",false)}/>}
    {!!member.director&&panel==="compte"&&<CollaboratorAccountDialog close={close} saved={()=>finish("Compte collaborateur créé.")}/>}
    {!!member.director&&panel==="habilitation"&&<TeamPermissionsDialog people={data.people} close={close}
      saved={()=>finish("Habilitation enregistrée.")}/>}
    {!!member.director&&(panel==="delegation"||panel==="reception")&&<AdministrationDialog panel={panel} data={data}
      save={()=>finish("Paramètres enregistrés.")} close={close}/>}
  </div>;
}

function SettingsGroup({title,children}:{title:string;children:ReactNode}){
  const id=useId();
  return <section className="grid min-w-0 gap-2.5" aria-labelledby={id}>
    <h2 id={id} className="text-base">{title}</h2>
    <Card className="gap-0 rounded-2xl border border-border p-1 shadow-none ring-0">
      <ul className="divide-y divide-border">{children}</ul>
    </Card>
  </section>;
}

function SettingsRow({title,value,icon,open}:{
  title:string;value?:string;icon:ReactNode;open:()=>void;
}){
  return <li className="min-w-0">
    <Button type="button" variant="ghost" aria-haspopup="dialog"
      className="h-auto min-h-13 w-full justify-start gap-2.5 rounded-lg px-2.5 py-2 text-left focus-visible:ring-inset sm:gap-3 sm:px-3" onClick={open}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <span className="font-medium">{title}</span>
        {value&&<span data-slot="setting-description"
          className="min-w-0 text-sm font-normal wrap-anywhere whitespace-normal text-muted-foreground sm:text-right">{value}</span>}
      </span>
      <IconChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground"/>
    </Button>
  </li>;
}

function AdministrationDialog({panel,data,save,close}:{
  panel:AdministrationPanel;data:TeamData;save:()=>Promise<void>;close:()=>void;
}){
  const peopleOptions=data.people.map(person=>({value:String(person.id),label:teamAccountLabel(person),director:person.director}));
  const intakeOptions=[closedIntake,...peopleOptions];
  const submit=async(body:unknown)=>{await api(`/equipe/${panel}`,body);await save();};
  return <EditorDialog title={panel==="delegation"?"Délégation de l’organigramme":"Réception des inscriptions"} description="Paramètres" close={close}>
    {panel==="delegation"?<DataForm label="Enregistrer la délégation" onSubmit={form=>submit({deputy:Number(text(form,"deputy"))||null,delegate:form.has("delegate")})}>
      <Field label="Adjoint"><FormSelect name="deputy" defaultValue={String(data.people.find(p=>p.deputy)?.id??"")}
        options={[{value:"",label:"À pourvoir"},...peopleOptions.filter(person=>!person.director)]}/></Field>
      <label className="radio-line"><Checkbox name="delegate" defaultChecked={!!data.config?.delegate}/>Autoriser l’adjoint à modifier l’organigramme</label>
    </DataForm>:<DataForm onSubmit={form=>submit({
      fiances:Number(text(form,"fiances"))||null,
      regularisation:Number(text(form,"regularisation"))||null,
      children:Number(text(form,"children"))||null,
    })}>
      <Field label="Formation des fiancés · EP1MR"><FormSelect name="fiances" defaultValue={String(data.config?.fiances_intake??"")}
        options={intakeOptions}/></Field>
      <Field label="Régularisation · EP1MT"><FormSelect name="regularisation" defaultValue={String(data.config?.regularisation_intake??"")}
        options={intakeOptions}/></Field>
      <Field label="Présentation des enfants"><FormSelect name="children" defaultValue={String(data.config?.child_intake??"")}
        options={intakeOptions}/></Field>
      <p className="footnote">Choisir un référent ouvre le formulaire. Pour la présentation des enfants, ouvrez aussi les inscriptions d’une cérémonie à venir.</p>
    </DataForm>}
  </EditorDialog>;
}
