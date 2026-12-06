"use client";
import {useEffect,useState} from "react";
import {z} from "zod";
import {api} from "@/lib/api";
import {directoryApi,type DirectoryCouple,type CoachFeedback} from "@/lib/couple-directory";
import {dateFr,today} from "@/lib/domain";
import {EditorDialog} from "./editor-dialog";
import {DataForm,ErrorNotice,Field,FormSelect,text} from "./forms";
import {DateField} from "./date-field";
import {Button} from "./ui/button";
import {Input} from "./ui/input";
import {Textarea} from "./ui/textarea";
import {notifySuccess} from "./ui/toast";

const draftSchema=z.object({day:z.string(),body:z.string(),nextAction:z.string()});
type Draft=z.infer<typeof draftSchema>;
const sessionDrafts=new Map<string,Draft>();

function readDraft(key:string){
  if(sessionDrafts.has(key))return sessionDrafts.get(key);
  try{
    const parsed=draftSchema.safeParse(JSON.parse(localStorage.getItem(key)??"null"));
    return parsed.success?parsed.data:undefined;
  }catch{return undefined;}
}

function storeDraft(key:string,draft?:Draft){
  if(draft)sessionDrafts.set(key,draft);
  else sessionDrafts.delete(key);
  try{
    if(draft)localStorage.setItem(key,JSON.stringify(draft));
    else localStorage.removeItem(key);
  }catch{/* The in-memory copy still supports closing and reopening the sheet. */}
}

function FeedbackForm({draftKey,first,submit}:{draftKey:string;first:boolean;submit:(form:FormData)=>Promise<void>}){
  const [restored]=useState(()=>readDraft(draftKey));
  const [draft,setDraft]=useState<Draft>(()=>restored??{day:today(),body:"",nextAction:""});
  function update(patch:Partial<Draft>){
    const next={...draft,...patch};
    setDraft(next);
    storeDraft(draftKey,next);
  }
  return <details open={first||!!restored}>
    <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">Ajouter un retour</summary>
    {restored&&<p className="footnote">Brouillon repris</p>}
    <DataForm label="Consigner le retour" onSubmit={async form=>{
      await submit(form);
      storeDraft(draftKey);
    }}>
      <DateField name="day" label="Date de l’échange" required defaultValue={draft.day} max={today()} onValueChange={(iso,input)=>update({day:iso||input})}/>
      <Field label="Note ou retour du couple coach"><Textarea name="body" required maxLength={4000} rows={3} value={draft.body} onChange={event=>update({body:event.target.value})}/></Field>
      <Field label="Prochaine action (facultative)"><Input name="nextAction" maxLength={500} value={draft.nextAction} onChange={event=>update({nextAction:event.target.value})}/></Field>
    </DataForm>
  </details>;
}

type CoachOption={id:number;name:string};

function AssignCoach({coach,coaches,save}:{coach:string;coaches:CoachOption[];save:(name:string,id?:number)=>Promise<void>}){
  const current=coaches.find(option=>option.name===coach);
  const [choice,choose]=useState(current?String(current.id):coaches.length?"none":"new");
  const options=[{value:"none",label:"Sans coach"},...coaches.map(row=>({value:String(row.id),label:row.name})),{value:"new",label:"Ajouter un nouveau couple coach"}];
  return <DataForm label={coach?"Enregistrer le couple coach":"Attribuer le couple coach"} onSubmit={async form=>{
    const selected=coaches.find(row=>String(row.id)===choice);
    await save(choice==="new"?text(form,"coach"):selected?.name??"",selected?.id);
  }}>
    <Field label="Couple coach"><FormSelect value={choice} onValueChange={value=>choose(value??"none")} options={options}/></Field>
    {choice==="new"&&<Field label="Nom du couple coach"><Input name="coach" required maxLength={180}/></Field>}
  </DataForm>;
}

export function CoupleCoaching({couple,memberId,close,saved}:{memberId:number;couple:DirectoryCouple;close:()=>void;saved:()=>void}){
  const path=directoryApi+"/suivi/"+couple.id;
  const [record,setRecord]=useState<{coach:string;revision:number;history:CoachFeedback[];coaches:CoachOption[]}>();
  const [error,setError]=useState("");
  const [editCoach,setEditCoach]=useState(false);
  const [version,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    api<NonNullable<typeof record>>(path).then(value=>{if(active)setRecord(value);})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[path,version]);
  function refresh(){setRecord(undefined);setError("");reload(v=>v+1);}
  return <EditorDialog title={couple.husband+" et "+couple.wife+" "+couple.familyName} description="Suivi du couple" close={close}>
    {error?<><ErrorNotice error={error}/><Button onClick={refresh}>Réessayer</Button></>:!record?<p role="status">Chargement du suivi…</p>:<div className="stack">
      {record.coach&&!editCoach&&<FeedbackForm draftKey={JSON.stringify(["vdc:retour",memberId,couple.id,record.coach])} first={!record.history.length} submit={async form=>{
        await api(path,{action:"feedback",coach:record.coach,day:text(form,"day"),body:text(form,"body"),nextAction:text(form,"nextAction")});
        refresh();saved();notifySuccess("Retour consigné.");
      }}/>}
      {editCoach||!record.coach?<AssignCoach coach={record.coach} coaches={record.coaches} save={async (coach,coachId)=>{
        await api(path,{action:"assign",coach,coachId,revision:record.revision});
        setEditCoach(false);refresh();saved();notifySuccess("Attribution enregistrée.");
      }}/>:<div className="flex flex-wrap items-baseline gap-x-2 border-y py-2 text-sm">
        <span className="text-muted-foreground">Couple coach</span><strong>{record.coach}</strong>
        <Button className="ml-auto" variant="ghost" aria-label="Modifier le couple coach" onClick={()=>setEditCoach(true)}>Modifier</Button>
      </div>}
      <section className="stack"><h3>Historique des retours</h3>
        {record.history.length?record.history.map(note=><article key={note.id} className="grid gap-1 border-t pt-3">
          <strong>{dateFr(note.day)}</strong><small>{note.coach} · Consigné par {note.author}</small>
          <p className="whitespace-pre-wrap break-words">{note.body}</p>
          {note.next_action&&<div className="mt-2"><strong className="block text-sm">Prochaine action</strong><p className="break-words">{note.next_action}</p></div>}
        </article>):<p className="footnote">Aucun retour consigné pour ce couple.</p>}
      </section>
    </div>}
  </EditorDialog>;
}
