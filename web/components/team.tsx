"use client";
import {useState} from "react";
import Link from "next/link";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconArrowLeft,IconCamera} from "@tabler/icons-react";
import {addMonths,format,isValid,parse} from "date-fns";
import {fr} from "date-fns/locale/fr";
import {api} from "@/lib/api";
import {poles,roles} from "@/lib/domain";
import {profilePhotoPath} from "@/lib/profile-photo";
import {cn} from "@/lib/utils";
import type {Member} from "@/lib/types";
import {DataForm,Field,FormSelect,text} from "./forms";
import {Checkbox} from "./ui/checkbox";
import {Button,buttonVariants} from "./ui/button";
import {Card} from "./ui/card";
import {EditorDialog} from "./editor-dialog";
import {CollaboratorAccountSheet,PasswordChangeSheet,ProfileNameSheet,TeamPermissionsSheet,teamAccountLabel} from "./account-settings";
import {MemberAvatar} from "./member-avatar";
import {ProfilePhotoEditor} from "./profile-photo-editor";
import {BirthdayList,type TeamData} from "./workspace";

const administrationPanels=["delegation","reception"] as const;
type AdministrationPanel=(typeof administrationPanels)[number];
type SettingsPanel=AdministrationPanel|"nom"|"mot-de-passe"|"compte"|"habilitation";
type Panel="anniversaire"|"organigramme"|"photo"|AdministrationPanel;
const birthdayReference=new Date(2000,0,1);
const emptyDateOption={value:"",label:"Choisir…"};
const dayOptions=[emptyDateOption,...Array.from({length:31},(_,i)=>({value:String(i+1),label:String(i+1)}))];
const monthOptions=[emptyDateOption,...Array.from({length:12},(_,i)=>({
  value:String(i+1),label:format(addMonths(birthdayReference,i),"LLLL",{locale:fr}),
}))];
const roleOptions=[{value:"",label:"Aucune affectation"},...roles.map(role=>({value:role,label:role}))];
const closedIntake={value:"",label:"Inscriptions fermées"};
export function Team({data,member,refresh}:{data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<Panel>(["anniversaire","organigramme","photo",...administrationPanels]));
  const [target,setTarget]=useState<number>();
  const [photoMessage,setPhotoMessage]=useState("");
  const [day,setDay]=useState(member.birth_day),[month,setMonth]=useState(member.birth_month),[share,setShare]=useState(!!member.show_birthday);
  const birthday=day&&month?parse(`${day}/${month}`,"d/M",birthdayReference):null;
  const set=(value:Panel)=>{setTarget(undefined);setPhotoMessage("");if(value==="anniversaire"){setDay(member.birth_day);setMonth(member.birth_month);setShare(!!member.show_birthday);}void setPanel(value);};
  const current=data.people.find(p=>p.id===target);
  const profile=data.people.find(p=>p.id===member.id);
  const change=async(op:"anniversaire"|"organigramme",body:unknown)=>{await api(`/equipe/${op}`,body);await refresh();await setPanel(null);};
  const visible=panel==="photo"&&profile||panel==="anniversaire"||panel==="organigramme"&&data.manage;
  const heading=panel==="photo"?"Ma photo":panel==="anniversaire"?"Mon anniversaire":current?.name??"Modifier l’organigramme";
  return <>
    <header className="page-heading"><div><h1>Équipe</h1></div><div className="actions">
      <Button variant="outline" onClick={()=>set("photo")}><IconCamera aria-hidden/> Ma photo</Button>
      <Button variant="outline" onClick={()=>set("anniversaire")}>Mon anniversaire</Button>
    </div></header>
    <div role="status" className={photoMessage?undefined:"sr-only"}>{photoMessage&&<p className="notice">{photoMessage}</p>}</div>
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
      {panel==="photo"&&profile&&<ProfilePhotoEditor person={profile} saved={async message=>{
        await refresh();await setPanel(null);setPhotoMessage(message);
      }}/>}
      {panel==="anniversaire"&&<DataForm onSubmit={()=>change(panel,{day,month,share})}>
        <div className="form-grid"><Field label="Jour"><FormSelect value={String(day??"")} onValueChange={value=>setDay(Number(value)||null)} options={dayOptions}/></Field>
        <Field label="Mois"><FormSelect value={String(month??"")} onValueChange={value=>setMonth(Number(value)||null)} options={monthOptions}/></Field></div>
        <label className="radio-line"><Checkbox checked={share} onCheckedChange={setShare}/>Partager le jour et le mois avec l’équipe</label>
        {share&&birthday&&isValid(birthday)&&<p className="notice"><strong>Aperçu pour l’équipe</strong><br/>{member.name} · {format(birthday,"d MMMM",{locale:fr})}</p>}</DataForm>}
      {panel==="organigramme"&&(current?<DataForm key={current.id} label="Enregistrer les affectations" onSubmit={form=>change(panel,{
        target:current.id,assignments:poles.flatMap((pole,i)=>text(form,"pole"+i)?[{pole,role:text(form,"pole"+i)}]:[]),
      })}>
        <Button type="button" variant="link" className="w-fit px-0" onClick={()=>setTarget(undefined)}><IconArrowLeft aria-hidden/> Retour aux membres</Button>
        <h3>Affectations dans l’équipe</h3>{poles.map((pole,i)=><Field key={pole} label={pole}><FormSelect name={"pole"+i} defaultValue={data.assignments.find(row=>row.member_id===current.id&&row.pole===pole)?.role??""} options={roleOptions}/></Field>)}</DataForm>:
        <ul className="history">{data.people.map(person=><li key={person.id}>
          <div className="flex items-center justify-between gap-3"><span className="min-w-0 wrap-anywhere">{person.name}</span>
            <Button variant="outline" aria-label={`Choisir ${person.name}`} onClick={()=>setTarget(person.id)}>Choisir</Button></div>
        </li>)}</ul>)}
    </EditorDialog>}
    {!!member.director&&(panel==="delegation"||panel==="reception")&&
      <AdministrationSheet panel={panel} data={data} save={async()=>{await refresh();await setPanel(null);}} close={()=>void setPanel(null)}/>}
  </>;
}

export function TeamSettings({data,member,refresh}:{data:TeamData;member:Member;refresh:()=>Promise<void>}){
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<SettingsPanel>(["nom","mot-de-passe","compte","habilitation",...administrationPanels]));
  const [saved,setSaved]=useState("");
  const open=(value:SettingsPanel)=>{setSaved("");void setPanel(value);};
  const close=()=>void setPanel(null);
  const finish=async(message:string)=>{await setPanel(null);setSaved(message);};
  const refreshAndFinish=async(message:string)=>{
    const status=await refresh().then(
      ()=>message,
      ()=>message+" Actualisez les paramètres pour afficher les changements.",
    );
    await finish(status);
  };
  const profileLinkClass=cn(buttonVariants({variant:"outline"}),"min-h-11 md:min-h-8");
  return <>
    <h1>Paramètres</h1>
    <div className="split-grid equal">
      <Card className="panel">
        <h2>Mon profil</h2>
        <p className="footnote">Choisissez les informations à partager avec les membres de l’équipe.</p>
        <div className="actions">
          <Link className={profileLinkClass} href={profilePhotoPath}>Ma photo</Link>
          <Link className={profileLinkClass} href="/equipe/?ouvrir=anniversaire">Mon anniversaire</Link>
        </div>
      </Card>
      <Card className="panel">
        <h2>Mon compte</h2>
        <p className="min-w-0 wrap-anywhere text-sm">{member.name}</p>
        <div className="actions">
          <Button variant="outline" aria-label="Modifier mon nom" onClick={()=>open("nom")}>Mon nom</Button>
          <Button variant="outline" aria-label="Changer le mot de passe" onClick={()=>open("mot-de-passe")}>Mot de passe</Button>
        </div>
      </Card>
      {!!member.director&&<Card className="panel">
        <h2>Administration</h2>
        <div className="actions">
          <Button variant="outline" aria-label="Gérer la délégation" onClick={()=>open("delegation")}>Délégation</Button>
          <Button variant="outline" aria-label="Réception des inscriptions" onClick={()=>open("reception")}>Inscriptions</Button>
        </div>
      </Card>}
      {!!member.director&&<Card className="panel">
        <h2>Comptes de l’équipe</h2>
        <div className="actions">
          <Button aria-label="Créer un compte" onClick={()=>open("compte")}>Créer</Button>
          <Button variant="outline" onClick={()=>open("habilitation")}>Habilitations</Button>
        </div>
      </Card>}
    </div>
    <p role="status" className={saved?"notice":"sr-only"}>{saved}</p>
    {panel==="nom"&&<ProfileNameSheet name={member.name} close={close} saved={()=>refreshAndFinish("Nom modifié.")}/>}
    {panel==="mot-de-passe"&&<PasswordChangeSheet close={close} saved={()=>finish("Mot de passe modifié.")}/>}
    {!!member.director&&panel==="compte"&&<CollaboratorAccountSheet close={close} saved={()=>refreshAndFinish("Compte collaborateur créé.")}/>}
    {!!member.director&&panel==="habilitation"&&<TeamPermissionsSheet people={data.people} close={close}
      saved={()=>refreshAndFinish("Habilitation enregistrée.")}/>}
    {!!member.director&&(panel==="delegation"||panel==="reception")&&<AdministrationSheet panel={panel} data={data}
      save={async()=>{await refresh();await finish("Paramètres enregistrés.");}} close={close}/>}
  </>;
}

function AdministrationSheet({panel,data,save,close}:{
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
      <p className="footnote">Les référents EP1MR et EP1MT doivent pouvoir consigner les décisions pastorales. Les inscriptions enfants demandent aussi une cérémonie à venir ouverte aux inscriptions.</p>
    </DataForm>}
  </EditorDialog>;
}
