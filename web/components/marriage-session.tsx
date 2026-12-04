"use client";
import {MarriageEmpty} from "./marriage-empty";
import {Checkbox} from "./ui/checkbox";
import {IconCalendar,IconPlus,IconCheck,IconChevronRight} from "@tabler/icons-react";
import {useEffect,useState} from "react";
import {api} from "@/lib/api";
import {dateFr} from "@/lib/domain";
import {sessionGroups,type SessionView,type PlannedSession,type SessionPlanning} from "@/lib/marriage-session";
import {DateField} from "./date-field";
import {DataForm,FormSelect,Field,ErrorNotice} from "./forms";
import {Input} from "./ui/input";
import {Card} from "./ui/card";
import {EditorDialog} from "./editor-dialog";
import {Textarea} from "./ui/textarea";
import {Button} from "./ui/button";

export function MarriageSession({formation,session,selectFormation,openPreparation}:{openPreparation:()=>void;formation:string|null;session:string|null;selectFormation:(name:string|null,session:string|null)=>void}){
  const [plan,setPlan]=useState<SessionPlanning>();
  const [adding,setAdding]=useState(false),[error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    api<SessionPlanning>("/mariage/session").then(data=>{if(active)setPlan(data);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[retry]);
  const currentFormation=formation&&plan?.formations.includes(formation)?formation:plan?.formations[0]??"";
  const sessions=plan?.sessions.filter(s=>s.formation===currentFormation)??[];
  const active=sessions.find(s=>s.id===session)??sessions[0];
  useEffect(()=>{
    if(currentFormation&&currentFormation!==formation)selectFormation(currentFormation,active?.id??null);
  },[currentFormation,formation,active?.id,selectFormation]);
  return <section className="session-planning grid min-w-0 gap-4">
    {!!plan?.formations.length&&<div className="flex flex-wrap items-end gap-3">
      {plan?.formations.length?<div className="w-full min-w-0 sm:max-w-sm"><Field label="Formation"><FormSelect value={currentFormation} onValueChange={value=>selectFormation(value,plan.sessions.find(s=>s.formation===value)?.id??null)} options={plan.formations.map(name=>({value:name,label:name}))}/></Field></div>:null}
      {!!sessions.length&&<Button variant="outline" onClick={()=>setAdding(true)}><IconPlus/>Planifier une session</Button>}
    </div>}
    {error&&<div><ErrorNotice error={error}/><Button onClick={()=>{setError("");setRetry(r=>r+1);}}>Recharger le planning</Button></div>}
    {sessions.length?<div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(14rem,1fr)_2fr]">
      <section aria-label="Calendrier des sessions" className="grid min-w-0 gap-1 rounded-xl border p-2">
        {sessions.map(s=><button type="button" key={s.id} aria-pressed={s.id===active?.id}
          className="flex min-w-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary/10" onClick={()=>selectFormation(currentFormation,s.id)}>
          <span className="min-w-0"><strong className="block break-words">{s.title}</strong><time className="text-sm text-muted-foreground" dateTime={s.day}>{dateFr(s.day)}</time></span>
          {s.id===active?.id&&<IconCheck className="shrink-0 text-primary" size={18} aria-hidden/>}
        </button>)}
      </section>
    {active&&<SessionDetail key={active.id} planned={active} saved={notes=>setPlan(old=>old&&({...old,sessions:old.sessions.map(s=>s.id===active.id?{...s,notes}:s)}))}/>}
    </div>:!error&&(plan?<MarriageEmpty icon={<IconCalendar/>} title={currentFormation?"Aucune session planifiée":"Aucune formation à planifier"} description={currentFormation?"Ajoutez une date au calendrier de cette formation pour commencer les préparatifs de la session.":"Créez d’abord la formation. Vous pourrez ensuite y ajouter les dates de ses sessions."}>
      {currentFormation?<Button onClick={()=>setAdding(true)}><IconPlus/>Planifier une session</Button>:<Button variant="outline" onClick={openPreparation}>Préparer une formation</Button>}
    </MarriageEmpty>:<p role="status">Chargement du planning…</p>)}
    {adding&&<EditorDialog title="Planifier une session" description="Rattachez la session à une formation du département." close={()=>setAdding(false)}>
      <DataForm label="Ajouter au planning" onSubmit={async form=>{
        const created=await api<PlannedSession>("/mariage/session",{action:"plan",...Object.fromEntries(form)});
        setPlan(old=>({formations:[...new Set([...(old?.formations??[]),created.formation])].sort(),sessions:[...(old?.sessions??[]),created].sort((a,b)=>a.day.localeCompare(b.day))}));
        selectFormation(created.formation,created.id);setAdding(false);
      }}>
        <Field label="Formation"><FormSelect name="formation" required defaultValue={currentFormation} options={(plan?.formations??[]).map(name=>({value:name,label:name}))}/></Field>
        <Field label="Nom de la session"><Input name="title" required maxLength={80}/></Field>
        <DateField label="Date de la session" name="day" required/>
        <Field label="Notes de préparation (facultatif)"><Textarea name="notes" maxLength={2000}/></Field>
      </DataForm></EditorDialog>}
  </section>;
}

function SessionDetail({planned,saved}:{planned:PlannedSession;saved:(notes:string)=>void}){
  const [scope]=useState({session:planned.id,day:planned.day});
  const [editing,setEditing]=useState(false);
  const [view,setView]=useState<SessionView>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const checks=view?.tasks,details=view?.logistics;
  useEffect(()=>{
    let active=true;setView(undefined);setError("");
    api<SessionView>("/mariage/session?"+new URLSearchParams(scope)).then(rows=>{if(active)setView(rows);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[scope]);
  async function toggle(group:string,index:number,checked:boolean){
    setBusy(true);setError("");
    try{setView(await api<SessionView>("/mariage/session",{...scope,group,index,checked}));}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function taskList(group:(typeof sessionGroups)[number]){
    return group.items.map((text,index)=>{
      const checked=checks?.includes(group.id+"-"+index)??false;
      return <label key={text} className="flex min-h-11 items-start gap-3 rounded-md px-2 py-2 hover:bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary">
        <Checkbox className="mt-1 shrink-0" disabled={busy} checked={checked} onCheckedChange={value=>void toggle(group.id,index,value)}/>
        <span className={checked?"text-muted-foreground":undefined}>{text}</span>
      </label>;
    });
  }
  const before=sessionGroups.find(group=>group.id==="presence")!;
  const remaining=before.items.filter((_,index)=>!checks?.includes(before.id+"-"+index)).length;
  return <section className="grid gap-4"><ErrorNotice error={error}/>
    <Card className="min-w-0 gap-3 rounded-xl border p-4 shadow-none sm:p-5"><div className="heading"><div className="min-w-0"><p className="text-sm text-muted-foreground">Session sélectionnée</p><h2 className="break-words">{planned.title}</h2>
      <time dateTime={planned.day}>{dateFr(planned.day)}</time></div>
    <Button variant="ghost" onClick={()=>setEditing(true)}>{planned.notes?"Modifier les notes":"Ajouter des notes"}</Button></div>
    {planned.notes&&<p className="whitespace-pre-wrap">{planned.notes}</p>}
    {editing&&<EditorDialog title="Notes de préparation" description={planned.title} close={()=>setEditing(false)}><DataForm label="Enregistrer les notes" onSubmit={async form=>{
      const result=await api<{notes:string}>("/mariage/session",{action:"notes",id:planned.id,previous:planned.notes,notes:form.get("notes")});saved(result.notes);setEditing(false);
    }}><Field label="Notes de préparation"><Textarea name="notes" maxLength={2000} defaultValue={planned.notes}/></Field></DataForm></EditorDialog>}
    {!checks&&!error&&<p role="status">Chargement des préparatifs…</p>}
    {checks&&<>
    <section className="grid gap-2 border-t pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3>Avant le jour J</h3>
        <span role="status" className="text-sm font-medium">{remaining===0?"Toutes les tâches sont cochées":remaining===1?"1 tâche restante":remaining+" tâches restantes"}</span></div>
      <div><p className="font-medium">{before.title}</p><p className="footnote">{before.owner}</p></div>
      <div>{taskList(before)}</div>
    </section>
    <div className="session-task-list"><details className="details-panel"><summary><IconChevronRight aria-hidden size={16}/>Participants et logistique</summary>
      <DataForm key={scope.session+scope.day+details?.revision} label="Enregistrer la logistique" onSubmit={async form=>{
        const logistics={confirmed:Number(form.get("confirmed")),revision:details?.revision??0,...Object.fromEntries(["budget","caterer","team","venue"].map(k=>[k,String(form.get(k)??"")]))};
        setBusy(true);
        try{setView(await api<SessionView>("/mariage/session",{...scope,logistics}));}finally{setBusy(false);}
      }}>
        <Field label="Nombre de participants confirmés"><Input name="confirmed" type="number" min={0} max={10000} required defaultValue={details?.confirmed}/></Field>
        {([["budget","Budget et contribution validés"],["caterer","Traiteur et commande"],["venue","Salle et horaires retenus"],["team","Équipe de coordination et répartition des rôles"]] as const).map(([key,label])=><Field key={key} label={label}><Input name={key} maxLength={800} defaultValue={details?.[key]}/></Field>)}
      </DataForm></details>
    <h3 className="mt-4">Le jour J</h3>
    {sessionGroups.filter(g=>g.daily&&g.id!==before.id).map(g=><details key={g.id} className="details-panel"><summary><IconChevronRight aria-hidden size={16}/><span>{g.title}</span><small className="text-muted-foreground"><span className="sr-only">Tâches cochées : </span>{g.items.filter((_,i)=>checks.includes(g.id+"-"+i)).length} sur {g.items.length}</small></summary>
      <p className="footnote mb-2">{g.owner}</p>{taskList(g)}</details>)}</div></>}</Card></section>;
}
