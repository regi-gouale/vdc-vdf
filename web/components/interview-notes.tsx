"use client";

import {useEffect,useId,useRef,useState} from "react";
import {IconArrowUp,IconPencil} from "@tabler/icons-react";
import type {InterviewNote} from "@/lib/types";
import {cn} from "@/lib/utils";
import {ErrorNotice,submitData} from "./forms";
import {Button} from "./ui/button";
import {FieldLabel} from "./ui/field";
import {InputGroup,InputGroupAddon,InputGroupButton,InputGroupTextarea} from "./ui/input-group";
import {ScrollArea} from "./ui/scroll-area";

const timestamp=new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Paris"});

export function InterviewNotes({notes,save}:{
  notes:InterviewNote[];save?:(body:string,id?:string)=>Promise<void>;
}){
  const [draft,setDraft]=useState("");
  const [editing,setEditing]=useState<{id:string;draft:string}>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const composerId=useId();
  const input=useRef<HTMLTextAreaElement>(null);
  const thread=useRef<HTMLDivElement>(null);
  const editingId=editing?.id;
  const value=editing?.draft??draft;

  useEffect(()=>{
    const viewport=thread.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if(viewport)viewport.scrollTop=viewport.scrollHeight;
  },[notes.length]);
  useEffect(()=>{if(editingId)input.current?.focus({preventScroll:true});},[editingId]);

  async function saveNote(){
    const body=value.trim();
    if(!save||pending||!body)return;
    setPending(true);
    setError("");
    setStatus("");
    try{
      await save(body,editingId);
      if(editingId)setEditing(undefined);
      else setDraft("");
      setStatus(editingId?"Note modifiée.":"Note ajoutée.");
    }catch(error){
      setError(error instanceof Error?error.message:"La note n’a pas pu être enregistrée.");
    }finally{setPending(false);}
  }

  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <p className="footnote">Visibles par le référent du dossier et le responsable.</p>
    <ScrollArea ref={thread} className="min-h-0 flex-1 rounded-2xl bg-muted/45 [&_[data-slot=scroll-area-thumb]]:bg-muted-foreground/45">
      {notes.length?<ol aria-label="Notes enregistrées" className="grid gap-3 p-3 pr-5">
        {notes.map((note,index)=>{
          const date=note.created_at?new Date(note.created_at.replace(" ","T")+"Z"):null;
          return <li key={note.id} className={cn("grid min-w-0 gap-1 rounded-2xl border bg-card px-3 pt-3 pb-2",editingId===note.id&&"border-primary")}>
            <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{note.body}</p>
            <div className="flex items-center justify-between gap-2">
              <p className="footnote">{date?<time dateTime={date.toISOString()}>{timestamp.format(date)}</time>:"Note existante"}
                {note.updated_at&&<span> · Modifiée</span>}
              </p>
              {save&&<Button variant="ghost" size="sm" disabled={pending||!!editing}
                aria-label={`Modifier la note ${index+1}`} onClick={()=>{setError("");setEditing({id:note.id,draft:note.body});}}>
                <IconPencil aria-hidden/> Modifier
              </Button>}
            </div>
          </li>;
        })}
      </ol>:<p className="p-4 text-sm text-muted-foreground">Aucune note d’entretien.</p>}
    </ScrollArea>
    {save&&<form className="grid shrink-0 gap-2" aria-busy={pending} onSubmit={event=>submitData(event,()=>void saveNote())}>
      <FieldLabel htmlFor={composerId}>{editing?"Modifier la note":"Nouvelle note"}</FieldLabel>
      <InputGroup>
        <InputGroupTextarea ref={input} id={composerId} name="body" required maxLength={12000} rows={2}
          className="min-h-14 max-h-32 overflow-y-auto [@media(max-height:420px)]:max-h-16"
          placeholder="Saisir la note…" value={value} disabled={pending}
          onChange={event=>{
            const next=event.currentTarget.value;
            if(editing)setEditing({...editing,draft:next});
            else setDraft(next);
          }}/>
        <InputGroupAddon align="block-end" className="justify-end pt-0 pb-2">
          {editing&&<InputGroupButton size="sm" variant="outline" disabled={pending} onClick={()=>{setEditing(undefined);setError("");}}>Annuler</InputGroupButton>}
          <InputGroupButton size="sm" type="submit" variant="default" disabled={pending||!value.trim()}>
            {pending?"Enregistrement…":editing?"Enregistrer":"Ajouter la note"} <IconArrowUp aria-hidden/>
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <ErrorNotice error={error}/>
      <p className="sr-only" role="status">{status}</p>
    </form>}
  </div>;
}
