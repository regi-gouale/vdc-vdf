"use client";

import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {IconArrowRight,IconCheck,IconCopy} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {kinds,programs,type Kind} from "@/lib/domain";
import {intakeField} from "@/lib/intake";
import type {TeamPerson} from "@/lib/types";
import {cn} from "@/lib/utils";
import {teamAccountLabel,TeamPermissionsDialog} from "./account-settings";
import {EditorDialog} from "./editor-dialog";
import {DataForm,Field,FormSelect} from "./forms";
import {Badge} from "./ui/badge";
import {Button,buttonVariants} from "./ui/button";
import {Card} from "./ui/card";
import {Input} from "./ui/input";
import type {TeamData} from "./workspace";

const descriptions:Record<Kind,string>={
  fiances:"Pour les fiancés qui préparent leur mariage.",
  regularisation:"Pour les couples mariés civilement ou à la coutume, ou qui vivent ensemble, et souhaitent une bénédiction nuptiale.",
  enfants:"Pour inscrire votre enfant à une présentation à l’église.",
};
const publicLabels:Record<Kind,string>={
  fiances:"S’inscrire en EP1MR",
  regularisation:"S’inscrire en EP1MT",
  enfants:"Inscrire un enfant",
};
const audiences:Record<Kind,string>={
  fiances:"Couples qui préparent leur mariage.",
  regularisation:"Couples mariés civilement, à la coutume ou en concubinage.",
  enfants:"Âge évalué au jour de la cérémonie.",
};
const publicPath=(kind:Kind)=>`/inscriptions/${kind}/`;
const ceremonyPath="/enfants/?vue=ceremonies&depuis=formulaires";

export function FormCatalog(props:{team:TeamData;refresh:()=>Promise<void>}|{team?:undefined}){
  return <>
    <header>
      <h1>Formulaires</h1>
      {props.team&&<p className="page-description">{props.team.config?"Ouvrez les inscriptions, puis partagez le lien du formulaire.":
        "Vérifiez que les inscriptions sont ouvertes avant de partager un lien."}</p>}
    </header>
    {props.team?<div className="application-grid [--application-card-min:18rem]">
      {kinds.map(kind=><IntakeCard key={kind} kind={kind} team={props.team} refresh={props.refresh}/>)}
    </div>:<div className="application-grid">
      {kinds.map(kind=><Card className="panel" key={kind}>
        <h2>{programs[kind]}</h2><p className="footnote">{descriptions[kind]}</p>
        <Link href={publicPath(kind)} className="back mt-auto">{publicLabels[kind]} <IconArrowRight className="size-4 shrink-0" aria-hidden/></Link>
      </Card>)}
    </div>}
  </>;
}

function IntakeCard({kind,team,refresh}:{kind:Kind;team:TeamData;refresh:()=>Promise<void>}){
  const titleId=useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const [editor,setEditor]=useState<"recipient"|"permissions">();
  const [notice,setNotice]=useState("");
  const active=team.intake[kind];
  const recipient=team.config?.[intakeField[kind]]??null;
  const person=team.people.find(person=>person.id===recipient);
  const eligible=team.people.filter(person=>kind==="enfants"||person.pastoral);
  const needsCeremony=kind==="enfants"&&!team.hasPublicCeremony;
  const needsAccount=!eligible.length&&team.people.every(person=>person.director);
  const manageLabel=active?"Gérer les inscriptions":eligible.length?"Ouvrir les inscriptions":"Habiliter un référent";
  const close=()=>{
    setEditor(undefined);
    requestAnimationFrame(()=>trigger.current?.focus());
  };
  const saved=async(message:string)=>{
    await refresh().catch(()=>{message+=" Actualisez la page pour voir le nouvel état.";});
    setNotice(message);
    close();
  };

  const managementButton=team.config&&(needsCeremony||needsAccount?
    <Link href={needsCeremony?ceremonyPath:"/parametres/?ouvrir=compte"}
      aria-label={needsCeremony?"Gérer les cérémonies":"Créer un compte"}
      className={cn(buttonVariants(),"min-h-11 px-2.5 md:min-h-9")}>
      {needsCeremony?"Cérémonies":"Créer"}
    </Link>:
    <Button ref={trigger} type="button" variant={active?"secondary":"default"} className="min-h-11 md:min-h-9"
      aria-label={`${manageLabel} · ${programs[kind]}`} onClick={()=>{
        setNotice("");
        setEditor(eligible.length?"recipient":"permissions");
      }}>{active?"Gérer":eligible.length?"Ouvrir":"Habiliter"}</Button>);

  return <Card role="region" aria-labelledby={titleId} className="min-w-0 gap-3 p-4 sm:p-5">
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5">
      <h2 id={titleId} className="leading-snug">{programs[kind]}</h2>
      <Badge variant={active?"secondary":"outline"} className={cn("w-fit",!active&&"status-warning")}>
        {active?"Ouvert":"Fermé"}
      </Badge>
      <p className="footnote col-span-2">{audiences[kind]}</p>
    </div>
    {team.config&&<div className="grid min-w-0 gap-1 text-sm">
      {person?<p className="wrap-anywhere"><span className="text-muted-foreground">Référent</span> · {person.name}</p>:
        <p className="text-muted-foreground">{eligible.length?"Référent à choisir":"Aucun référent habilité aux décisions pastorales."}</p>}
      {needsCeremony&&<p className="text-muted-foreground">Aucune cérémonie à venir ouverte aux inscriptions.</p>}
    </div>}
    <div className="mt-auto grid w-full min-w-0 gap-2">
      <PublicFormActions kind={kind} active={active} managementButton={managementButton}/>
      <p role="status" className={notice?"footnote":"sr-only"}>{notice}</p>
    </div>
    {team.config&&editor==="recipient"&&<IntakeDialog kind={kind} active={active} recipient={recipient} people={eligible}
      onPermissions={()=>setEditor("permissions")} close={close} saved={saved}/>}
    {team.config&&editor==="permissions"&&<TeamPermissionsDialog people={team.people} close={close} saved={async()=>{
      await refresh();
      setEditor("recipient");
    }}/>}
  </Card>;
}

function IntakeDialog({kind,active,recipient,people,close,saved,onPermissions}:{
  kind:Kind;active:boolean;recipient:number|null;people:TeamPerson[];close:()=>void;
  saved:(message:string)=>Promise<void>;onPermissions:()=>void;
}){
  const [selection,setSelection]=useState(recipient?String(recipient):null);
  const help=useId();
  const closing=active&&selection==="";
  const options=people.map(person=>({value:String(person.id),label:teamAccountLabel(person)}));
  if(active)options.push({value:"",label:"Aucun · fermer les inscriptions"});
  const label=closing?"Fermer les inscriptions":active?"Enregistrer":"Ouvrir les inscriptions";

  return <EditorDialog title={programs[kind]} description={active?"Ce formulaire accepte des inscriptions.":"Choisissez qui recevra les nouvelles inscriptions."} close={close}>
    <DataForm label={label} secondaryAction={<Button type="button" variant="outline" onClick={close}>Annuler</Button>}
      onSubmit={async()=>{
        if(selection===null)throw Error("Choisissez un référent pour ouvrir les inscriptions.");
        await api("/equipe/reception",{kind,recipient:closing?null:Number(selection),expectedRecipient:recipient});
        await saved(closing?"Inscriptions fermées.":active?"Référent mis à jour.":"Inscriptions ouvertes. Vous pouvez partager le lien.");
      }}>
      <Field label="Référent des inscriptions"><FormSelect options={options} value={selection} onValueChange={setSelection}
        aria-describedby={help} placeholder="Choisir un référent…"/></Field>
      <p id={help} className="footnote">{closing?"Le lien public affichera que les inscriptions sont fermées. Les dossiers déjà reçus restent accessibles.":
        active?"Ce réglage s’applique aux nouvelles inscriptions.":"Le formulaire public acceptera les inscriptions dès l’ouverture."}</p>
      {kind!=="enfants"&&!closing&&<div className="grid gap-1 justify-items-start">
        <p className="footnote">Le référent doit pouvoir consigner les décisions pastorales.</p>
        <Button type="button" variant="link" className="min-h-11 px-0 md:min-h-8" onClick={onPermissions}>Habiliter un membre</Button>
      </div>}
    </DataForm>
  </EditorDialog>;
}

function PublicFormActions({kind,active,managementButton}:{kind:Kind;active:boolean;managementButton:ReactNode}){
  const [copyMessage,setCopyMessage]=useState("");
  const [manualUrl,setManualUrl]=useState("");
  const fallback=useRef<HTMLInputElement>(null);
  const path=publicPath(kind);
  const program=programs[kind];
  useEffect(()=>{
    if(manualUrl){
      fallback.current?.focus();
      fallback.current?.select();
    }
  },[manualUrl]);

  async function copy(){
    const url=new URL(path,window.location.origin).href;
    setCopyMessage("");
    setManualUrl("");
    try{
      await navigator.clipboard.writeText(url);
      const local=["localhost","127.0.0.1","[::1]"].includes(window.location.hostname);
      setCopyMessage(!active?"Lien copié. Les inscriptions sont fermées.":local?
        "Lien local copié. Il fonctionne sur cet ordinateur.":"Lien copié. Collez-le dans WhatsApp.");
    }catch{
      setManualUrl(url);
    }
  }

  const Icon=copyMessage?IconCheck:IconCopy;
  return <div className="grid w-full min-w-0 gap-2">
    <div className="actions sm:gap-2">
      {managementButton}
      <Button type="button" variant="outline" className="min-h-11 md:min-h-9" aria-label={`Copier le lien public · ${program}`} onClick={()=>void copy()}>
        <Icon aria-hidden/> Copier
      </Button>
      <Link href={path} className="back min-h-11 md:min-h-9" aria-label={`Aperçu du formulaire · ${program}`}>
        Aperçu
      </Link>
    </div>
    <p role="status" className={copyMessage||manualUrl?"footnote":"sr-only"}>
      {copyMessage||(manualUrl?"Copie automatique indisponible. Copiez le lien ci-dessous.":"")}
    </p>
    {manualUrl&&<Field label="Lien public"><Input ref={fallback} value={manualUrl} readOnly onFocus={event=>event.currentTarget.select()}/></Field>}
  </div>;
}
