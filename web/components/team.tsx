"use client";
import {useId,useState,type ReactNode} from "react";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconArrowLeft,IconCake,IconCamera,IconChevronRight,IconInbox,IconLock,IconShieldCheck,IconSitemap,IconUser,IconUserPlus} from "@tabler/icons-react";
import {addMonths,format,isValid,parse} from "date-fns";
import {fr} from "date-fns/locale/fr";
import {api} from "@/lib/api";
import {poles,roles,today} from "@/lib/domain";
import type {Member} from "@/lib/types";
import {DataForm,Field,FormSelect,text} from "./forms";
import {Checkbox} from "./ui/checkbox";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {EditorDialog} from "./editor-dialog";
import {CollaboratorAccountDialog,PasswordChangeDialog,ProfileNameDialog,TeamPermissionsDialog,teamAccountLabel} from "./account-settings";
import {MemberAvatar} from "./member-avatar";
import {ProfilePhotoEditor} from "./profile-photo-editor";
import {BirthdayList,type TeamData} from "./workspace";

const administrationPanels=["delegation","reception"] as const;
type AdministrationPanel=(typeof administrationPanels)[number];
type SettingsPanel=AdministrationPanel|"nom"|"photo"|"anniversaire"|"mot-de-passe"|"compte"|"habilitation";
type Panel="anniversaire"|"organigramme"|"photo"|AdministrationPanel;
const birthdayReference=new Date(2000,0,1);
const emptyDateOption={value:"",label:"Choisir…"};
const dayOptions=[emptyDateOption,...Array.from({length:31},(_,i)=>({value:String(i+1),label:String(i+1)}))];
const monthOptions=[emptyDateOption,...Array.from({length:12},(_,i)=>({
  value:String(i+1),label:format(addMonths(birthdayReference,i),"LLLL",{locale:fr}),
}))];
const roleOptions=[{value:"",label:"Aucune affectation"},...roles.map(role=>({value:role,label:role}))];
const closedIntake={value:"",label:"Inscriptions fermées"};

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
  return <DataForm label="Enregistrer l’anniversaire" onSubmit={async()=>{
    await api("/equipe/anniversaire",{day,month,share});
    await saved();
  }}>
    <div className="form-grid">
      <Field label="Jour"><FormSelect value={String(day??"")} onValueChange={value=>setDay(Number(value)||null)} options={dayOptions}/></Field>
      <Field label="Mois"><FormSelect value={String(month??"")} onValueChange={value=>setMonth(Number(value)||null)} options={monthOptions}/></Field>
    </div>
    <label className="radio-line"><Checkbox checked={share} onCheckedChange={setShare}/>Partager le jour et le mois avec l’équipe</label>
    {share&&birthday&&<p className="notice"><strong>Aperçu pour l’équipe</strong><br/>{member.name} · {birthday}</p>}
  </DataForm>;
}

export function Team({data,member,refresh}:{data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<Panel>(["anniversaire","organigramme","photo",...administrationPanels]));
  const [target,setTarget]=useState<number>();
  const [message,setMessage]=useState("");
  const set=(value:Panel)=>{setTarget(undefined);setMessage("");void setPanel(value);};
  const current=data.people.find(p=>p.id===target);
  const profile=data.people.find(p=>p.id===member.id);
  const finish=async(status:string)=>{
    await refresh().catch(()=>{status+=" Actualisez la page pour voir vos changements.";});
    await setPanel(null);
    setMessage(status);
  };
  const visible=panel==="photo"&&profile||panel==="anniversaire"||panel==="organigramme"&&data.manage;
  const heading=panel==="photo"?"Ma photo":panel==="anniversaire"?"Mon anniversaire":current?.name??"Modifier l’organigramme";
  return <>
    <header className="page-heading"><div><h1>Équipe</h1></div><div className="actions">
      <Button variant="outline" onClick={()=>set("photo")}><IconCamera aria-hidden/> Ma photo</Button>
      <Button variant="outline" onClick={()=>set("anniversaire")}>Mon anniversaire</Button>
    </div></header>
    <div role="status" className={message?undefined:"sr-only"}>{message&&<p className="notice">{message}</p>}</div>
    <div className="split-grid"><Card className="panel">
      <div className="heading items-center"><h2>Organigramme</h2>{data.manage&&<Button variant="outline" onClick={()=>set("organigramme")}>Modifier l’organigramme</Button>}</div>
      <dl className="form-grid rounded-xl bg-muted p-3 sm:p-4">
        <div><dt className="footnote">Responsable</dt><dd className="font-medium">{data.people.find(p=>p.director)?.name||"À pourvoir"}</dd></div>
        <div><dt className="footnote">Adjoint</dt><dd className="font-medium">{data.people.find(p=>p.deputy)?.name||"À pourvoir"}</dd></div>
      </dl>
      <div className="organization">{poles.map(pole=>{
        const assigned=data.assignments.filter(row=>row.pole===pole);
        return <div key={pole}><h3>{pole}</h3><ul className="plain">{assigned.length?assigned.map(row=><li key={row.member_id}><strong>{row.name}</strong> <small>{row.role}</small></li>):<li>{pole==="Événements"?"Coordination tournante":"À pourvoir"}</li>}</ul></div>;
      })}</div></Card>
    <div className="stack content-start">
      <Card className="panel"><h2>Prochains anniversaires</h2><BirthdayList birthdays={data.birthdays}/></Card>
      <Card className="panel"><h2>Membres de l’équipe</h2>
        <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {data.people.map(person=><li key={person.id} className="flex min-w-0 items-center gap-2">
            <MemberAvatar person={person}/><span className="text-sm wrap-anywhere">{person.name}</span>
          </li>)}
        </ul>
      </Card>
    </div></div>
    {panel&&visible&&<EditorDialog title={heading} description={panel==="photo"||panel==="anniversaire"?member.name:"Équipe"} close={()=>void setPanel(null)}>
      {panel==="photo"&&profile&&<ProfilePhotoEditor person={profile} saved={finish}/>}
      {panel==="anniversaire"&&<BirthdayEditor member={member} saved={()=>finish("Anniversaire enregistré.")}/>}
      {panel==="organigramme"&&(current?<DataForm key={current.id} label="Enregistrer les affectations" onSubmit={async form=>{
        await api("/equipe/organigramme",{target:current.id,assignments:poles.flatMap((pole,i)=>text(form,"pole"+i)?[{pole,role:text(form,"pole"+i)}]:[])});
        await finish("Affectations enregistrées.");
      }}>
        <Button type="button" variant="link" className="w-fit px-0" onClick={()=>setTarget(undefined)}><IconArrowLeft aria-hidden/> Retour aux membres</Button>
        <h3>Affectations dans l’équipe</h3>{poles.map((pole,i)=><Field key={pole} label={pole}><FormSelect name={"pole"+i} defaultValue={data.assignments.find(row=>row.member_id===current.id&&row.pole===pole)?.role??""} options={roleOptions}/></Field>)}</DataForm>:
        <ul className="history">{data.people.map(person=><li key={person.id}>
          <div className="flex items-center justify-between gap-3"><span className="min-w-0 wrap-anywhere">{person.name}</span>
            <Button variant="outline" aria-label={`Choisir ${person.name}`} onClick={()=>setTarget(person.id)}>Choisir</Button></div>
        </li>)}</ul>)}
    </EditorDialog>}
    {!!member.director&&(panel==="delegation"||panel==="reception")&&
      <AdministrationDialog panel={panel} data={data} save={()=>finish("Paramètres enregistrés.")} close={()=>void setPanel(null)}/>}
  </>;
}

export function TeamSettings({data,member,refresh}:{data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<SettingsPanel>(["nom","photo","anniversaire","mot-de-passe","compte","habilitation",...administrationPanels]));
  const [saved,setSaved]=useState<{panel:SettingsPanel;message:string}>();
  const open=(value:SettingsPanel)=>{setSaved(undefined);void setPanel(value);};
  const close=()=>void setPanel(null);
  const finish=async(message:string,reload=true)=>{
    if(!panel)return;
    if(reload)await refresh().catch(()=>{message+=" Actualisez la page pour voir vos changements.";});
    await setPanel(null);
    setSaved({panel,message});
  };
  const profile=data.people.find(person=>person.id===member.id)??{...member,photo_version:null};
  const birthday=birthdayText(member.birth_day,member.birth_month);
  const deputy=data.people.find(person=>person.deputy);
  const pastoralCount=data.people.filter(person=>person.pastoral&&!person.director).length;
  const currentDay=today();
  const openCeremony=data.ceremonies.some(event=>event.open&&event.day>=currentDay);
  const openForms=[data.config?.fiances_intake,data.config?.regularisation_intake,
    openCeremony&&data.config?.child_intake].filter(Boolean).length;
  const row=(key:SettingsPanel,title:string,icon:ReactNode,value?:string)=><SettingsRow
    title={title} icon={icon} value={value} open={()=>open(key)} feedback={saved?.panel===key?saved.message:undefined}/>;

  return <div className="grid w-full max-w-3xl gap-7" data-page="settings">
    <h1>Paramètres</h1>
    <SettingsGroup title="Mon compte">
      {row("nom","Modifier mon nom",<IconUser/>,member.name)}
      {row("photo","Photo de profil",<MemberAvatar person={profile} className="size-6"/>,profile.photo_version?"Photo ajoutée":"Aucune photo")}
      {row("anniversaire","Mon anniversaire",<IconCake/>,birthday?`${birthday} · ${member.show_birthday?"Partagé":"Privé"}`:"À renseigner")}
      {row("mot-de-passe","Changer le mot de passe",<IconLock/>)}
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

function SettingsRow({title,value,icon,open,feedback}:{
  title:string;value?:string;icon:ReactNode;open:()=>void;feedback?:string;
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
    <p role="status" className={feedback?"px-3 pb-2 text-sm text-foreground sm:pl-14":"sr-only"}>{feedback}</p>
  </li>;
}

function AdministrationDialog({panel,data,save,close}:{
  panel:AdministrationPanel;data:TeamData;save:()=>Promise<void>;close:()=>void;
}){
  const peopleOptions=data.people.map(person=>({value:String(person.id),label:teamAccountLabel(person),director:person.director,pastoral:person.pastoral}));
  const marriageOptions=[closedIntake,...peopleOptions.filter(person=>person.pastoral)];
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
        options={marriageOptions}/></Field>
      <Field label="Régularisation · EP1MT"><FormSelect name="regularisation" defaultValue={String(data.config?.regularisation_intake??"")}
        options={marriageOptions}/></Field>
      <Field label="Présentation des enfants"><FormSelect name="children" defaultValue={String(data.config?.child_intake??"")}
        options={[closedIntake,...peopleOptions]}/></Field>
      <p className="footnote">Choisir un référent habilité ouvre EP1MR ou EP1MT. Pour la présentation des enfants, il faut aussi une cérémonie à venir ouverte aux inscriptions.</p>
    </DataForm>}
  </EditorDialog>;
}
