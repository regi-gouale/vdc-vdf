"use client";

import {useId,useState} from "react";
import Link from "next/link";
import {IconArrowLeft,IconPlus} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {dateFr,today} from "@/lib/domain";
import type {Ceremony} from "@/lib/types";
import {cn} from "@/lib/utils";
import {EditorDialog} from "./editor-dialog";
import {DateField} from "./date-field";
import {DataForm,Field,text} from "./forms";
import {Button,buttonVariants} from "./ui/button";
import {Card} from "./ui/card";
import {Checkbox} from "./ui/checkbox";
import {Input} from "./ui/input";

export function CeremonyCreateButton({canManage,open}:{canManage:boolean;open:()=>void}){
  const description=useId();
  return <div className="grid gap-1 justify-items-start">
    <Button disabled={!canManage} onClick={open} aria-describedby={canManage?undefined:description}>
      <IconPlus aria-hidden/> Nouvelle cérémonie
    </Button>
    {!canManage&&<p id={description} className="footnote">Création réservée à la responsable et à l’adjoint délégué.</p>}
  </div>;
}

export function Ceremonies({events,canManage,refresh,back,fromForms=false}:{
  events:Ceremony[];canManage:boolean;refresh:()=>Promise<void>;back:()=>void;fromForms?:boolean;
}){
  const [editor,setEditor]=useState<Ceremony|"new">();
  const [notice,setNotice]=useState("");
  const currentDay=today();
  const upcoming=events.filter(event=>event.day>=currentDay).sort((a,b)=>a.day.localeCompare(b.day));
  const past=events.filter(event=>event.day<currentDay).sort((a,b)=>b.day.localeCompare(a.day));
  const edited=editor==="new"?undefined:editor;
  const close=()=>setEditor(undefined);
  const edit=canManage?(event:Ceremony)=>{setNotice("");setEditor(event);}:undefined;

  return <>
    <header className="grid gap-2">
      {fromForms?<Link href="/formulaires/" className="back"><IconArrowLeft className="size-4" aria-hidden/> Retour aux formulaires</Link>:
        <Button variant="link" className="w-fit justify-start px-0" onClick={back}><IconArrowLeft aria-hidden/> Présentation des enfants</Button>}
      <div className="page-heading">
        <h1>Cérémonies</h1>
        <CeremonyCreateButton canManage={canManage} open={()=>{setNotice("");setEditor("new");}}/>
      </div>
    </header>
    <p role="status" className={notice?"notice":"sr-only"}>{notice}</p>
    <div className="split-grid equal">
      <CeremonyList events={upcoming} edit={edit}/>
      <CeremonyList events={past} past edit={edit}/>
    </div>
    {canManage&&editor&&<CeremonyEditor event={edited} refresh={refresh} close={close} saved={()=>{
      close();
      setNotice(edited?"Cérémonie mise à jour.":"Cérémonie créée.");
    }}/>}
  </>;
}

export function CeremonyEditor({event,refresh,close,saved}:{
  event?:Ceremony;refresh:()=>Promise<void>;close:()=>void;saved:(id:string)=>void|Promise<void>;
}){
  const [id]=useState(()=>event?.id??crypto.randomUUID());
  return <EditorDialog title={event?"Modifier la cérémonie":"Nouvelle cérémonie"}
    description="Présentation des enfants" close={close}>
    <DataForm label={event?"Enregistrer":"Créer la cérémonie"}
      secondaryAction={<Button type="button" variant="outline" onClick={close}>Annuler</Button>}
      onSubmit={async form=>{
        await api("/equipe/ceremonie",{id,day:text(form,"day"),place:text(form,"place"),open:form.has("open")});
        await refresh();
        await saved(id);
      }}>
      <DateField label="Date" name="day" defaultValue={event?.day} required/>
      <Field label="Lieu"><Input name="place" maxLength={160} defaultValue={event?.place} required/></Field>
      <label className="check-inline"><Checkbox name="open" defaultChecked={!!event?.open}/> Ouvrir les inscriptions publiques</label>
      <p className="footnote">Le formulaire public propose les dates du jour et à venir dont les inscriptions sont ouvertes.</p>
    </DataForm>
  </EditorDialog>;
}

function CeremonyList({events,past=false,edit}:{
  events:Ceremony[];past?:boolean;edit?:(event:Ceremony)=>void;
}){
  return <Card className="panel">
    <h2>{past?"Cérémonies passées":"Prochaines cérémonies"}</h2>
    {events.length?<ul className="history">{events.map(event=>{
      const date=dateFr(event.day);
      const name=`la cérémonie du ${date} à ${event.place}`;
      return <li key={event.id}>
        <div className="heading items-center gap-2">
          <div className="min-w-0">
            <p className="font-medium wrap-anywhere"><time dateTime={event.day}>{date}</time> · {event.place}</p>
            {!past&&<p className="footnote">{event.open?"Inscriptions ouvertes":"Inscriptions fermées"}</p>}
          </div>
          <div className="actions">
            <Link href={`/enfants/?ceremonie=${encodeURIComponent(event.id)}`} aria-label={`Voir ${name}`}
              className={cn(buttonVariants({variant:"outline"}),"min-h-11 md:min-h-9")}>Voir</Link>
            {edit&&<Button variant="ghost" aria-label={`Modifier ${name}`} onClick={()=>edit(event)}>Modifier</Button>}
          </div>
        </div>
      </li>;
    })}</ul>:<p className="footnote">{past?"Aucune cérémonie passée.":"Aucune cérémonie à venir."}</p>}
  </Card>;
}
