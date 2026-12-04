"use client";
import {MarriageEmpty} from "./marriage-empty";
import {IconChecklist,IconDots,IconArrowDown,IconArrowUp,IconPencil,IconPlus,IconTrash} from "@tabler/icons-react";
import {DropdownMenu,DropdownMenuContent,DropdownMenuGroup,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuItem,DropdownMenuTrigger} from "./ui/dropdown-menu";
import {Checkbox} from "./ui/checkbox";
import {useEffect,useState} from "react";
import Link from "next/link";
import {api} from "@/lib/api";
import {dateFr,today} from "@/lib/domain";
import type {Training} from "@/lib/marriage-session";
import {ChecklistDragHandle,type DropTarget} from "./checklist-drag-handle";
import {DateField} from "./date-field";
import {DataForm,FormSelect,ErrorNotice,Field} from "./forms";
import {EditorDialog} from "./editor-dialog";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Input} from "./ui/input";

const path="/mariage/session";
const audiences={both:"Fiancés et régularisation",fiances:"Fiancés",regularisation:"Régularisation"};
function ChecklistSourceField({formations}:{formations:Training[]}){
  const [name,setName]=useState("");
  const source=formations.find(formation=>formation.name===name);
  return <div className="grid gap-2">
    <Field label="Checklist de préparation"><FormSelect name="source" value={name} onValueChange={value=>setName(value??"")} aria-describedby="checklist-source-help"
      options={[{value:"",label:"Checklist standard"},...formations.map(row=>({value:row.name,label:row.name}))]}/></Field>
    <p id="checklist-source-help" className="footnote">{source?"Toutes les cases seront décochées dans la nouvelle formation.":"Choisissez une formation pour prévisualiser sa checklist et la reprendre."}</p>
    {source&&<section aria-label="Aperçu de la checklist" className="min-w-0 rounded-lg border p-3 [overflow-wrap:anywhere]">
      <h3 className="text-sm font-semibold">Aperçu de la checklist</h3>
      {source.sections.length===0&&<p className="footnote mt-2">Cette checklist ne contient aucune rubrique.</p>}
      {source.sections.map(section=>{
        const steps=source.steps.filter(step=>step.section===section.id);
        return <div key={section.id} className="mt-3 border-t pt-3">
          <h4 className="text-sm font-medium">{section.title}</h4>
          {steps.length?<ol className="mt-1 list-decimal space-y-1 pl-6 text-sm">{steps.map(step=><li key={step.task}>{step.label}</li>)}</ol>:
            <p className="footnote mt-1">Aucune étape.</p>}
        </div>;
      })}
    </section>}
  </div>;
}

export function TrainingPreparation({selected,setSelected}:{selected:string|null;setSelected:(name:string|null)=>void}){
  const [sectionTarget,setSectionTarget]=useState<DropTarget|null>(null);
  const [dropTarget,setDropTarget]=useState<DropTarget|null>(null);
  const [rows,setRows]=useState<Training[]>();
  const [editor,setEditor]=useState<Training|"new">(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [stepEditor,setStepEditor]=useState<{name:string;group:string;task:string;remove?:string;previous?:string}>();
  const [sectionEditor,setSectionEditor]=useState<{action:"add-section"|"rename-section"|"remove-section";name:string;id:string;previous?:string;tasks?:string[]}>();
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    api<Training[]>(path+"?trainings=1").then(data=>{if(live)setRows(data);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[retry]);
  const active=rows?.find(r=>r.name===selected)??rows?.[0];
  useEffect(()=>{if(active&&active.name!==selected)setSelected(active.name);},[active,selected,setSelected]);
  const editing=editor&&editor!=="new"?editor:undefined;
  async function updateChecklist(change:{name:string}&({action:"training-task";task:string;checked:boolean}|{action:"move-step";task:string;group:string;direction:"up"|"down";neighbor:string}|{action:"drop-step";task:string;group:string;destination:string;before:string|null}|{action:"transfer-step";task:string;group:string;destination:string}|{action:"move-section";id:string;order:string[];direction?:"up"|"down";toIndex?:number})){
    setBusy(true);setError("");
    try{setRows(await api<Training[]>(path,change));}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="grid min-w-0 gap-5">
    <div className="grid gap-3">
      {active&&<div className="flex flex-wrap items-end gap-3">
        {active&&<div className="min-w-0 w-full sm:max-w-sm"><Field label="Formation"><FormSelect value={active.name} onValueChange={value=>void setSelected(value)} options={(rows??[]).map(r=>({value:r.name,label:r.name}))}/></Field></div>}
        <Button variant="outline" disabled={!rows||busy} onClick={()=>setEditor("new")}><IconPlus/>Créer une formation</Button>
      </div>}
      {active?<><p className="text-sm text-muted-foreground">{audiences[active.audience]} · {active.opens?"Ouverture des inscriptions le "+dateFr(active.opens):"Date d’ouverture à définir"}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <button type="button" className="underline underline-offset-4" disabled={busy} onClick={()=>setEditor(active)}>Configurer les inscriptions</button>
          {active.opens&&(["fiances","regularisation"] as const).filter(k=>active.audience==="both"||active.audience===k).map(k=><Link className="underline underline-offset-4" href={"/inscriptions/"+k+"/?formation="+encodeURIComponent(active.name)} key={k}>Formulaire · {audiences[k]}</Link>)}
        </div></>:!error&&(rows?<MarriageEmpty icon={<IconChecklist/>} title="Aucune formation créée" description="Créez une formation pour préparer sa checklist et choisir la date d’ouverture des inscriptions.">
          <Button onClick={()=>setEditor("new")}><IconPlus/>Créer une formation</Button>
        </MarriageEmpty>:<p role="status">Chargement des formations…</p>)}
    </div>
    {error&&<div><ErrorNotice error={error}/><Button onClick={()=>{setError("");setRetry(r=>r+1);}}>Recharger</Button></div>}
    {active&&<Card className="panel"><div className="heading"><h2>Checklist de préparation</h2>
      <Button variant="outline" disabled={busy} onClick={()=>setSectionEditor({action:"add-section",name:active.name,id:crypto.randomUUID()})}><IconPlus/>Ajouter une rubrique</Button></div>
      {active.sections.map((g,index)=><fieldset key={active.name+":"+g.id} data-drop-section={g.id} className={`grid gap-1 border-t py-2 ${sectionTarget?.before===g.id?"shadow-[0_-2px_var(--primary)]":sectionTarget&&sectionTarget.before===null&&index===active.sections.length-1?"shadow-[0_2px_var(--primary)]":""}`}>
      <legend className="sr-only">{g.title}</legend><div className="flex items-center justify-between gap-2">{active.sections.length>1&&<ChecklistDragHandle kind="section" item={g.id} label={g.title} disabled={busy} preview={setSectionTarget} drop={({before})=>{
          const order=active.sections.map(section=>section.id);
          const remaining=order.filter(id=>id!==g.id);
          const toIndex=before===null?remaining.length:remaining.indexOf(before);
          if(toIndex>=0&&toIndex!==index)void updateChecklist({action:"move-section",name:active.name,id:g.id,order,toIndex});
        }}/>}
        <h3 className="min-w-0 flex-1 font-semibold">{g.title}</h3>
        <DropdownMenu><DropdownMenuTrigger aria-label={`Actions de la rubrique « ${g.title} »`} render={<Button disabled={busy} variant="ghost" size="icon"/>}><IconDots/></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={()=>setSectionEditor({action:"rename-section",name:active.name,id:g.id,previous:g.title})}><IconPencil/>Renommer</DropdownMenuItem>
            {(["up","down"] as const).map(direction=><DropdownMenuItem key={direction} disabled={!active.sections[index+(direction==="up"?-1:1)]}
              onClick={()=>void updateChecklist({action:"move-section",name:active.name,id:g.id,order:active.sections.map(section=>section.id),direction})}>
              {direction==="up"?<><IconArrowUp/>Monter</>:<><IconArrowDown/>Descendre</>}
            </DropdownMenuItem>)}
            <DropdownMenuItem onClick={()=>setSectionEditor({action:"remove-section",name:active.name,id:g.id,previous:g.title,tasks:active.steps.filter(step=>step.section===g.id).map(step=>step.task)})}><IconTrash/>Supprimer</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
      </div>{g.owner&&<p className="footnote">{g.owner}</p>}
      {active.steps.filter(step=>step.section===g.id).map((step,index,steps)=><div key={step.task} data-drag-step={step.task} className={`flex min-w-0 items-start justify-between gap-2 ${dropTarget?.section===g.id&&dropTarget.before===step.task?"shadow-[0_-2px_var(--primary)]":""}`}>
        <ChecklistDragHandle kind="step" label={step.label} item={step.task} disabled={busy} preview={setDropTarget} drop={({section,before})=>{
          if(section===g.id&&before===(steps[index+1]?.task??null))return;
          void updateChecklist({action:"drop-step",name:active.name,task:step.task,group:g.id,destination:section,before});
        }}/>
        <label className="flex min-w-0 flex-1 items-start gap-2 py-2 [overflow-wrap:anywhere]"><Checkbox className="mt-1" disabled={busy} checked={active.tasks.includes(step.task)} onCheckedChange={checked=>void updateChecklist({action:"training-task",name:active.name,task:step.task,checked})}/>{step.label}</label>
        <DropdownMenu>
          <DropdownMenuTrigger disabled={busy} aria-label={`Actions de l’étape « ${step.label} »`} render={<Button size="icon" variant="ghost" className="shrink-0 text-muted-foreground"/>}><IconDots/></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={()=>setStepEditor({name:active.name,group:g.id,task:step.task,previous:step.label})}><IconPencil/>Renommer</DropdownMenuItem>
            {(["up","down"] as const).map(direction=>{
              const neighbor=steps[index+(direction==="up"?-1:1)];
              return <DropdownMenuItem key={direction} disabled={!neighbor} onClick={()=>void updateChecklist({action:"move-step",name:active.name,group:g.id,task:step.task,direction,neighbor:neighbor.task})}>
                {direction==="up"?<><IconArrowUp/>Monter</>:<><IconArrowDown/>Descendre</>}
              </DropdownMenuItem>;
            })}
            {active.sections.length>1&&<DropdownMenuGroup>
              <DropdownMenuSeparator/><DropdownMenuLabel>Déplacer vers</DropdownMenuLabel>
              {active.sections.filter(section=>section.id!==g.id).map(section=><DropdownMenuItem key={section.id}
                onClick={()=>void updateChecklist({action:"transfer-step",name:active.name,task:step.task,group:g.id,destination:section.id})}>{section.title}</DropdownMenuItem>)}
            </DropdownMenuGroup>}
            <DropdownMenuSeparator/>
            <DropdownMenuItem variant="destructive" onClick={()=>setStepEditor({name:active.name,group:g.id,task:step.task,remove:step.label})}><IconTrash/>Supprimer</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>)}
      <div className={dropTarget?.section===g.id&&dropTarget.before===null?"shadow-[0_-2px_var(--primary)]":undefined}><Button className="justify-self-start text-muted-foreground" variant="ghost" size="sm" disabled={busy} onClick={()=>setStepEditor({name:active.name,group:g.id,task:crypto.randomUUID()})}><IconPlus/>Ajouter une étape</Button></div>
    </fieldset>)}</Card>}
    {sectionEditor&&<EditorDialog title={sectionEditor.action==="remove-section"?"Supprimer la rubrique ?":sectionEditor.action==="rename-section"?"Renommer la rubrique":"Ajouter une rubrique"} description={sectionEditor.name} close={()=>setSectionEditor(undefined)}>
      <DataForm label={sectionEditor.action==="remove-section"?"Supprimer la rubrique":"Enregistrer"} secondaryAction={<Button type="button" variant="outline" onClick={()=>setSectionEditor(undefined)}>Annuler</Button>}
        onSubmit={async form=>{
          setRows(await api<Training[]>(path,{...sectionEditor,title:form.get("title")}));
          setSectionEditor(undefined);
        }}>
        {sectionEditor.action==="remove-section"?<p>La rubrique « {sectionEditor.previous} » sera supprimée{sectionEditor.tasks?.length?` avec toutes ses étapes (${sectionEditor.tasks.length})`:""}.</p>:
          <Field label="Nom de la rubrique"><Input name="title" defaultValue={sectionEditor.previous} required maxLength={160} pattern=".*\S.*"/></Field>}
      </DataForm>
    </EditorDialog>}
    {stepEditor&&<EditorDialog title={stepEditor.remove?"Supprimer cette étape ?":stepEditor.previous?"Renommer l’étape":"Ajouter une étape"} description={stepEditor.remove??stepEditor.name} close={()=>setStepEditor(undefined)}>
      <DataForm label={stepEditor.remove?"Supprimer l’étape":stepEditor.previous?"Enregistrer":"Ajouter l’étape"} secondaryAction={<Button type="button" variant="outline" onClick={()=>setStepEditor(undefined)}>Annuler</Button>} onSubmit={async form=>{
        const {name,group,task,remove,previous}=stepEditor;
        setRows(await api<Training[]>(path,remove?{action:"remove-step",name,task}:{action:previous?"rename-step":"add-step",previous,name,group,task,label:form.get("label")}));
        setStepEditor(undefined);
      }}>{stepEditor.remove?<p>Cette étape sera retirée de la checklist de {stepEditor.name}.</p>:<Field label="Nom de l’étape"><Input name="label" defaultValue={stepEditor.previous} required maxLength={400} pattern=".*\S.*"/></Field>}</DataForm>
    </EditorDialog>}
    {editor&&<EditorDialog title={editing?"Configurer les inscriptions":"Créer une formation"} description={editing?.name??"Choisissez le public et la date d’ouverture du formulaire."} close={()=>setEditor(undefined)}>
      <DataForm onSubmit={async form=>{
        const name=editing?.name??String(form.get("name"));
        const data=await api<Training[]>(path,{action:"training",name,source:form.get("source")||undefined,opens:form.get("opens"),audience:form.get("audience"),previous:editing&&{opens:editing.opens,audience:editing.audience}});
        setRows(data);void setSelected(name.trim());setEditor(undefined);
      }}>
      {!editing&&<Field label="Nom de la formation"><Input required maxLength={80} name="name"/></Field>}
      {!editing&&!!rows?.length&&<ChecklistSourceField formations={rows}/>}
      <Field label="Public"><FormSelect name="audience" defaultValue={editing?.audience??"both"} options={Object.entries(audiences).map(([value,label])=>({value,label}))}/></Field>
      <DateField label="Date d’ouverture des inscriptions" name="opens" required defaultValue={editing?.opens??today()}/></DataForm>
    </EditorDialog>}</section>;
}
