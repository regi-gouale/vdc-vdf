"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Tabs, TabsList, TabsTrigger, TabsContent} from "./ui/tabs";
import {Badge} from "./ui/badge";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconArrowLeft,IconArrowRight,IconCircleDot,IconCheck} from "@tabler/icons-react";
import {api,ApiError} from "@/lib/api";
import {cn} from "@/lib/utils";
import {ageAt,childOptions,childProgress,dateFr,decisions,fieldsFor,stages,tasks,timeFr,today} from "@/lib/domain";
import {fullDatePattern,dateTimeFr,parseTimestamp} from "@/lib/dates";
import type {CaseDetail,Person} from "@/lib/types";
import {AnswerFields,answersFrom,casePath,DataForm,ErrorNotice,Field,fieldPath,FormSelect,knownFamilyOptions,text} from "./forms";
import {RadioGroup, RadioGroupItem} from "./ui/radio-group";
import {Checkbox} from "./ui/checkbox";
import {notifySuccess} from "./ui/toast";
import {Button,buttonVariants} from "./ui/button";
import {Input} from "./ui/input";
import {Textarea} from "./ui/textarea";
import {Card} from "./ui/card";
import {EditorDialog} from "./editor-dialog";
import {DateField} from "./date-field";
import {marriageItems} from "@/lib/marriage-flow";
import {MarriageOrganisation} from "./marriage-organisation";
import {InterviewNotes} from "./interview-notes";
type Panel="suivi"|"decision"|"date"|"note"|"equipe"|"contact"|"intervenants";
type TaskSection=keyof typeof tasks;
type Mutation=(op:string,values?:unknown)=>Promise<void>;
const periods=["avant","pendant","apres"] as const;

export function CaseScreen({people,field}:{people:Person[];field:boolean}){
  const [id]=useQueryState("id");
  const [item,setItem]=useState<CaseDetail>(),[error,setError]=useState("");
  const [readError,setReadError]=useState<{message:string;retryable:boolean}>();
  const [retry,setRetry]=useState(0);
  const [working,setWorking]=useState(false);
  const [panel,setPanel]=useQueryState("ouvrir",parseAsStringEnum<Panel>(["suivi","decision","date","note","equipe","contact","intervenants"]));
  useEffect(()=>{
    if(!id)return;
    let live=true;
    api<CaseDetail>(`/dossiers/${encodeURIComponent(id)}`).then(value=>{if(live)setItem(value);}).catch(error=>{
      if(!live)return;
      const unavailable=error instanceof ApiError&&error.status===404;
      setReadError({message:unavailable?"Ce dossier est introuvable ou vous n’y avez pas accès.":error.message,retryable:!unavailable});
    });
    return()=>{live=false;};
  },[id,retry]);
  const mutate:Mutation=async(op,values={})=>{
    if(!id||!item)return;
    const endpoint=op==="parcours"?`/mariage/dossier/${encodeURIComponent(id)}`:`/dossiers/${encodeURIComponent(id)}/${op}`;
    await api(endpoint,{...(values as object),revision:item.revision});
    setItem(await api<CaseDetail>(`/dossiers/${encodeURIComponent(id)}`));
  };
  const quick:Mutation=async(op,values)=>{
    if(working)return;
    setWorking(true);setError("");
    try{
      await mutate(op,values);
      if(op!=="check"&&op!=="parcours")notifySuccess("Dossier mis à jour.");
    }
    catch(error){setError(error instanceof Error?error.message:"Action indisponible.");}
    finally{setWorking(false);}
  };
  if(!id||readError)return <Card className="panel max-w-xl">
    <h1>Dossier indisponible</h1>
    <p>{readError?.message??"Choisissez un dossier depuis l’accueil."}</p>
    <div className="actions">
      <Link href="/" className="back"><IconArrowLeft className="size-4" aria-hidden/> Retour à l’accueil</Link>
      {readError?.retryable&&<Button variant="outline" onClick={()=>{setReadError(undefined);setRetry(value=>value+1);}}>Réessayer</Button>}
    </div>
  </Card>;
  if(!item||item.id!==id)return <p role="status">Chargement du dossier…</p>;
  const child=item.kind==="enfants";
  const canEditTracking=item.editable&&(child||item.stage!==6);
  if(field)return <><ErrorNotice error={error}/><FieldDay item={item} run={quick}/></>;
  const age=child&&item.birth&&item.event_day?ageAt(item.birth,item.event_day):null;
  const action=age?.check&&item.participation!=="confirmed"?"Vérifier l’âge au jour de la cérémonie":item.action;
  const complete=child?item.presence==="present"&&item.certificate==="given":item.stage===6;
  const preparationAction=!!item.blessing_day&&(action==="Faire valider le déroulé"||action==="Faire le point sur la préparation du jour J");
  const informing=!child&&action==="Informer le couple de la validation";
  const confirmingDate=!child&&action==="Confirmer la date avec les pasteurs";
  const pastoralDecision=!child&&item.stage===4;
  const actionLabel=informing?"Marquer le couple informé":preparationAction?"Voir la préparation":
    confirmingDate?"Saisir la date":pastoralDecision?"Consigner la décision":"Mettre à jour le suivi";
  const canRunAction=item.editable&&(!(confirmingDate||pastoralDecision)||item.pastoral);
  const open=(p:Panel)=>void setPanel(p);
  const nextAction=()=>{
    if(informing)void quick("informer");
    else if(preparationAction){
      const preparation=document.getElementById("preparation");
      preparation?.focus({preventScroll:true});
      preparation?.scrollIntoView({block:"start"});
    }
    else if(confirmingDate)open("date");
    else open(pastoralDecision?"decision":"suivi");
  };
  const canReadNotes=item.notes!==undefined;
  const allow=panel==="contact"||panel==="note"&&canReadNotes||item.editable&&(panel==="suivi"&&canEditTracking||panel==="equipe"||
    panel==="intervenants"&&!!item.blessing_day&&item.stage===5||
    item.pastoral&&(panel==="decision"&&item.stage===4||panel==="date"&&item.stage===5));
  const actionBlock=!complete&&<div className={child?"banner next":"flex flex-wrap items-center justify-between gap-3 border-t pt-4"}><div className="grid gap-1"><small>Prochaine action</small><strong>{action}</strong>{item.due&&<span>Échéance le {dateFr(item.due)}</span>}</div>
      {canRunAction&&<Button variant={child?"secondary":"default"} disabled={working} onClick={nextAction}>{actionLabel}</Button>}</div>;
  return <>
    <header className="grid gap-2">
      <Link className="back" href={child?"/enfants/":"/couples/?couple="+encodeURIComponent(item.id)}><IconArrowLeft className="size-4" aria-hidden/>{child?"Présentation":"Mariage"}</Link>
      <div className="page-heading"><div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1>{item.title}</h1>
          {child?age&&<Badge variant="secondary">{age.label} le jour J</Badge>:
            <Badge variant="secondary">{item.kind==="fiances"?"EP1MR":"EP1MT"}</Badge>}
        </div>
        <div className="meta">{item.formation&&<span>Formation <strong>{item.formation}</strong></span>}<span>Référent <strong>{item.ref_name}</strong></span>{item.coach&&<span>Couple coach <strong>{item.coach}</strong></span>}
        {child&&<span>{dateFr(item.event_day)} · {item.event_place}</span>}</div></div>
        <div className="actions">
          {item.blessing_day&&<Link href={fieldPath(item.id)} className={cn(buttonVariants({variant:"outline"}),"min-h-11 md:min-h-8")}>Liste du jour J</Link>}
          {canEditTracking&&<Button variant="outline" onClick={()=>open("suivi")}>Modifier la fiche</Button>}
        </div>
      </div>
    </header>
    <ErrorNotice error={error}/>
    {age?.check&&<p className="notice warning">À vérifier · L’enfant aura au moins deux ans le jour de la cérémonie.</p>}
    {item.blessing_day&&<div className="banner confirmed"><div><small>Date confirmée par les pasteurs</small><strong>{dateFr(item.blessing_day)} · {timeFr(item.blessing_time)}</strong><span>{item.blessing_place} · Consignée le {dateFr(item.date_confirmed_on)}</span></div><IconCheck className="seal" aria-hidden/></div>}
    {(child||item.blessing_day)&&actionBlock}
    {complete&&<p className="notice">{child?"Présentation terminée":"Dossier clôturé"}</p>}
    {child?<ChildTimeline item={item}/>:item.blessing_day?
      <><div className="split-grid scroll-mt-4" id="preparation" tabIndex={-1}><Card className="panel"><h2>À préparer avant le jour J</h2>
        <Checklist item={item} section="prep" run={quick} openSpeakers={()=>open("intervenants")}/>
      </Card><Card className="panel"><h2>Repères du jour J</h2><p className="footnote">L’équipe arrive deux heures avant la cérémonie.</p>
        {item.pastoral&&item.stage===5&&<p><Button variant="ghost" onClick={()=>open("date")}>Modifier la date</Button></p>}</Card></div>
        <details open className="details-panel"><summary>Parcours du couple</summary><Timeline item={item} working={working} update={values=>quick("parcours",values)}/></details></>:
      <div className="split-grid"><Card className="panel rounded-xl shadow-none"><h2>Parcours du couple</h2><Timeline item={item} working={working} update={values=>quick("parcours",values)}/>{actionBlock}</Card><Card className="panel rounded-xl shadow-none"><h2>Bénédiction nuptiale</h2><Badge variant="outline" className="status-warning">Date à confirmer</Badge>
        <p>La date peut être confirmée après validation du parcours.</p>{item.pastoral&&item.stage===5&&!confirmingDate&&<Button variant="outline" onClick={()=>open("date")}>Saisir la date</Button>}
        <details className="border-t pt-3"><summary className="cursor-pointer py-1 font-medium">Voir les préparatifs ({tasks.prep.length+1})</summary><ul className="mt-3 list-disc space-y-2 pl-5"><li>Date confirmée par les pasteurs</li>{tasks.prep.map(([id,label])=><li key={id}>{label}</li>)}</ul></details></Card></div>}
    {!child&&item.editable&&((item.stage<4&&!item.marriage_flow?.some(n=>n.id==="etape-4"))||item.stage===5&&item.blessing_day&&item.blessing_day<=today()&&item.checked.civil)&&<p><Button variant="outline" disabled={working} onClick={()=>void quick("avancer")}>{item.stage<4?"Étape suivante":"Clôturer le dossier"}</Button></p>}
    {!child&&<MarriageOrganisation item={item} save={values=>mutate("organisation",{values})}/>}
    <Card className="panel">
      <h2>Informations du dossier</h2>
      <div className="grid gap-1 text-sm">
        <h3>Équipe de suivi</h3>
        <p><strong>{item.ref_name}</strong> · Référent</p>
        {item.followers.map(person=><p key={person.id}>{person.name}</p>)}
      </div>
      <div className="actions">
        <Button variant="outline" aria-label={item.editable?"Modifier les réponses":"Voir les réponses"} onClick={()=>open("contact")}>Réponses</Button>
        {canReadNotes&&<Button variant="outline" aria-label="Notes d’entretien" onClick={()=>open("note")}>Notes</Button>}
        {item.editable&&<Button variant="outline" aria-label="Gérer les accès" onClick={()=>open("equipe")}>Accès</Button>}
      </div>
    </Card>
    <details className="details-panel"><summary>Historique du dossier</summary><ul className="history">{item.history.map((h,i)=><li key={i}><strong>{h.label}</strong><small>{h.name||"Formulaire public"} · {dateTimeFr(parseTimestamp(h.created_at),fullDatePattern)}</small></li>)}</ul></details>
    {panel==="note"&&allow&&<EditorDialog title="Notes d’entretien" description={item.title} close={()=>void setPanel(null)} scrollContent={false}>
      <InterviewNotes notes={item.notes??[]} save={item.editable?(body,id)=>mutate("notes",{body,id}):undefined}/>
    </EditorDialog>}
    {panel&&panel!=="note"&&allow&&<CasePanel key={panel} panel={panel} item={item} people={people.filter(p=>p.id!==item.ref)} close={()=>void setPanel(null)}
      run={async(op,values)=>{await mutate(op,values);await setPanel(null);notifySuccess("Dossier mis à jour.");}}/>}
  </>;
}
function Timeline({item,working,update}:{item:CaseDetail;working:boolean;update:(values:{status:string;item?:string;checked?:boolean})=>Promise<void>}){
  if(item.kind==="enfants")return null;
  const flow=item.marriage_flow,active=flow?.find(node=>node.id===item.marriage_status);
  if(flow&&active){
    const steps=marriageItems(active.detail);
    const checks:{status:string;item:string}[]=JSON.parse(item.marriage_checks??"[]");
    const pending=steps.filter(step=>!checks.some(check=>check.status===active.id&&check.item===step));
    const previous=active.id==="inscription"?undefined:flow.find(node=>node.next.includes(active.id));
    return <ol aria-label="Parcours du couple" className="marriage-timeline !mt-0">
      {previous&&<li data-state="previous"><IconCheck aria-hidden/><div><small>Étape précédente</small><strong>{previous.label}</strong></div></li>}
      <li data-state="current" aria-current="step"><IconCircleDot aria-hidden/><div><small>Étape actuelle</small><strong>{active.label}</strong>
        <section aria-label="Sous-étapes de l’étape actuelle" className="mt-2 text-sm">
          <p role="status" className="font-medium">{pending.length===1?"1 sous-étape à valider":pending.length?pending.length+" sous-étapes à valider":steps.length?"Toutes les sous-étapes sont validées":"Aucune sous-étape prévue"}</p>
          {steps.map(step=><label key={step} className="flex min-h-11 items-center gap-2 py-1 sm:min-h-8">
            <Checkbox disabled={working||!item.editable} checked={!pending.includes(step)} onCheckedChange={checked=>void update({status:active.id,item:step,checked})}/>
            <span className={pending.includes(step)?undefined:"text-muted-foreground"}>{step}</span>
          </label>)}
        </section></div></li>
      {flow.filter(node=>active.next.includes(node.id)).map(node=>{
        const approval=node.id==="etape-5"&&item.decision!=="approved";
        const closure=node.id==="etape-6"&&item.stage!==6;
        return <li key={node.id}><IconArrowRight aria-hidden/><div><small>Étape suivante possible</small><strong>{node.label}</strong>
          {approval&&<p>L’accord des pasteurs doit être consigné.</p>}
          {closure&&<p>La clôture du dossier doit être consignée.</p>}
          {item.editable&&<Button size="sm" className="h-auto min-h-9 max-w-full whitespace-normal" disabled={working||pending.length>0||approval||closure} onClick={()=>void update({status:node.id})}>Passer à « {node.label} »</Button>}
        </div></li>;
      })}
    </ol>;
  }
  return <ol className="timeline">{stages[item.kind].map((label,i)=><li key={label} className={i<item.stage||item.stage===6?"done":i===item.stage?"current":""}>
    <span className="step-dot" aria-hidden>{i<item.stage||item.stage===6?<IconCheck size={16}/>:null}</span><div><strong>{label}</strong>
    {i===4&&item.decision_date&&<small>{decisions[item.decision as keyof typeof decisions]} · {dateFr(item.decision_date)}</small>}
    {i===item.stage&&item.stage<6&&<small>{i===4?"En attente":"En cours"}</small>}</div></li>)}</ol>;
}
function ChildTimeline({item}:{item:CaseDetail}){
  const labels=["Inscription enregistrée","Participation confirmée par la famille","Photo transmise au multimédia","Certificat prêt","Présence le jour J","Présentation et remise du certificat"];
  const done=[true,item.participation==="confirmed",item.photo==="sent",item.certificate!=="draft",item.presence==="present",item.certificate==="given"];
  return <div className="split-grid"><Card className="panel"><h2>Suivi de l’inscription</h2><ol className="timeline">{labels.map((label,i)=><li key={label} className={done[i]?"done":""}><span className="step-dot">{done[i]?<IconCheck size={16}/>:null}</span><div><strong>{label}</strong>{i===4&&<small>{childProgress[item.presence]}</small>}</div></li>)}</ol></Card>
  <Card className="panel"><h2>Famille</h2><p><strong>{item.answers.parent}</strong></p><p>{item.known==="yes"?"Famille connue de l’équipe":item.known==="no"?"Famille nouvelle pour l’équipe":"Lien avec l’équipe à préciser"}</p><div className="rule"/><h2>Jour J</h2><p>{item.participation==="confirmed"?"Cet enfant est sur la liste des inscriptions confirmées.":"Participation à confirmer."}</p><Link href={`/enfants/?ceremonie=${item.event_id}&vue=jour-j`} className={cn(buttonVariants({variant:"outline"}),"w-fit min-h-11 md:min-h-9")}>Liste du jour J</Link></Card></div>;
}
function Checklist({item,section,run,openSpeakers}:{item:CaseDetail;section:TaskSection;run:Mutation;openSpeakers?:()=>void}){
  const [pending,setPending]=useState<string>();
  return <>{tasks[section].map(([id,label,detail])=>{
    const checked=item.checked[id];
    if(section==="prep"&&id==="speakers")return <div className="task speaker-task" key={id}><div><strong>{label}</strong>{item.speakers?<><small>{item.speakers.moderator} · Modération</small><small>{item.speakers.preacher} · Prédication</small></>:<small>{item.ref_name}</small>}</div>
      {item.editable&&item.stage===5&&<Button variant="outline" onClick={openSpeakers}>{item.speakers?"Modifier":"Renseigner"}</Button>}</div>;
    const canCheck=section==="prep"?item.editable:item.canCheckDay;
    const disabled=!!pending||item.stage!==5||!canCheck||id==="signal"&&!item.checked.civil;
    return <label className="check-control" key={id} id={id}>
      <Checkbox className="size-5" checked={!!checked} disabled={disabled} aria-labelledby={`task-label-${id}`} onCheckedChange={async value=>{
        setPending(id);try{await run("check",{section,item:id,checked:value});}finally{setPending(undefined);}
      }}/>
      <span><strong id={`task-label-${id}`}>{label}</strong>{detail&&<small>{detail}</small>}{checked&&<small>Vérifié par {checked.name}</small>}</span>
    </label>;
  })}</>;
}
function FieldDay({item,run}:{item:CaseDetail;run:Mutation}){
  const [period,setPeriod]=useQueryState("temps",parseAsStringEnum([...periods]).withDefault("avant"));
  if(!item.blessing_day||!item.blessing_time)return <ErrorNotice error="La date de bénédiction doit être confirmée." />;
  const labels={avant:"Avant",pendant:"Pendant",apres:"Après"};
  const completed=tasks[period].filter(([id])=>item.checked[id]).length;
  return <div className="day-page">
    <header className="grid gap-2">
      <Link className="back" href={casePath(item.id)}><IconArrowLeft className="size-4" aria-hidden/> Retour au dossier</Link>
      <h1>Liste du jour J</h1>
      <p className="font-medium">{item.title}</p>
      <p className="footnote">{dateFr(item.blessing_day)} · {timeFr(item.blessing_time)} · {item.blessing_place}</p>
    </header>
    <details className="details-panel"><summary>Placement et circulation de l’équipe</summary>
      <p>Tenue sobre, confortable et harmonisée aux couleurs des mariés. Une fois les préparatifs terminés, chacun rejoint son poste avant leur arrivée.</p>
      <p>Dans l’auditorium, conserver l’agencement. Famille du marié côté leaders, famille de la mariée côté chantres. Placer les témoins et les intervenants près des premiers rangs selon les places disponibles. Garder libre le couloir du cortège.</p>
      <p>Pendant les entrées, la prière, les vœux et les photos officielles, rester en place. Pour un déplacement indispensable, passer sur le côté en respectant les axes photo et vidéo. Attendre le signal du référent avant de circuler à la fin.</p>
    </details>
    <Tabs value={period} onValueChange={value=>void setPeriod(periods.find(key=>key===value)??"avant")}>
      <TabsList aria-label="Moment de la cérémonie" className="field-tabs w-full">{periods.map(key=><TabsTrigger key={key} value={key}>{labels[key]}</TabsTrigger>)}</TabsList>
      <TabsContent value={period}>
    <Card className="panel"><div className="heading items-center"><h2>{labels[period]} la bénédiction</h2>
      <p className="footnote tabular-nums" role="status">{completed}/{tasks[period].length} tâches cochées</p></div>
    {period==="avant"&&<p><strong>{timeFr(item.blessing_time,2)}</strong> · Arrivée de l’équipe</p>}
    {period==="pendant"&&<p><strong>{timeFr(item.blessing_time)}</strong> · Début de la cérémonie</p>}
    <Checklist item={item} section={period} run={run}/></Card></TabsContent></Tabs></div>;
}
function CasePanel({panel,item,people,close,run}:{panel:Exclude<Panel,"note">;item:CaseDetail;people:Person[];close:()=>void;run:Mutation}){
  const labels={suivi:item.kind==="enfants"?"Suivi de l’enfant":"Suivi du couple",decision:"Validation des pasteurs",date:"Date de bénédiction",equipe:"Équipe de suivi",contact:"Réponses à l’inscription",intervenants:"Modérateur et prédicateur"};
  const [decision,setDecision]=useState(item.decision);
  const child=item.kind==="enfants";
  return <EditorDialog title={labels[panel]} description={item.title} close={close}>
    {panel==="decision"&&<DataForm label="Enregistrer la décision" onSubmit={form=>run("decider",{decision,day:text(form,"day"),followup:text(form,"followup"),note:text(form,"note")})}>
      <fieldset className="choice-group"><legend>Décision des pasteurs</legend><RadioGroup name="decision" value={decision} onValueChange={value=>setDecision(String(value))}>{Object.entries(decisions).map(([value,label])=><label className="radio-line" key={value}><RadioGroupItem value={value}/>{label}</label>)}</RadioGroup></fieldset>
      {decision!=="waiting"&&<DateField label="Date de la décision" name="day" defaultValue={item.decision_date||""} max={today()} required/>}
      {decision==="more"&&<Field label="Suite à donner (visible à l’équipe de suivi)"><Input name="followup" maxLength={180} required/></Field>}
      <Field label="Note de suivi privée (facultative)"><Textarea name="note" maxLength={1200}/></Field>
      {decision==="approved"&&<p className="notice">Après l’enregistrement, vous pourrez informer le couple et préparer la bénédiction. Les pasteurs doivent encore confirmer la date.</p>}
    </DataForm>}
    {panel==="date"&&<DataForm label="Enregistrer la date" onSubmit={form=>run("date",Object.fromEntries(form))}>
      <DateField label="Date" name="day" defaultValue={item.blessing_day||""} required/>
      <Field label="Heure"><Input type="time" name="time" defaultValue={item.blessing_time||""} required/></Field>
      <Field label="Lieu"><Input name="place" maxLength={180} defaultValue={item.blessing_place||""} required/></Field></DataForm>}
    {panel==="equipe"&&<DataForm label="Enregistrer les accès" onSubmit={form=>run("equipe",{followers:form.getAll("followers").map(Number)})}>
      <p>Les membres affectés peuvent consulter le dossier et cocher la liste de la bénédiction le jour J.</p>
      <fieldset className="choice-group"><legend>Membres qui suivent le dossier</legend><div className="grid gap-2">{people.map(p=><label key={p.id} className="radio-line"><Checkbox name="followers" value={String(p.id)} defaultChecked={item.followers.some(f=>f.id===p.id)}/>{p.name}</label>)}</div></fieldset></DataForm>}
    {panel==="contact"&&(item.editable?<DataForm onSubmit={form=>run("contact",{answers:answersFrom(item.kind,form)})}><AnswerFields kind={item.kind} values={item.answers}/></DataForm>:<dl className="answers">{Object.entries(item.answers).map(([key,value])=><div key={key}><dt>{fieldsFor(item.kind).find(field=>field[0]===key)?.[1]??key}</dt><dd>{value}</dd></div>)}</dl>)}
    {panel==="intervenants"&&<DataForm label="Enregistrer les intervenants" onSubmit={form=>run("intervenants",Object.fromEntries(form))}>
      <Field label="Modérateur"><Input name="moderator" defaultValue={item.speakers?.moderator} required maxLength={120}/></Field>
      <Field label="Prédicateur"><Input name="preacher" defaultValue={item.speakers?.preacher} required maxLength={120}/></Field></DataForm>}
    {panel==="suivi"&&<DataForm label="Enregistrer le suivi" onSubmit={form=>run(child?"enfant":"suivi",Object.fromEntries(form))}>
      <Field label={child?"Prénom et nom":"Nom du dossier"}><Input name="title" defaultValue={item.title} maxLength={child?160:320} required/></Field>
      {child?<><DateField label="Date de naissance" name="birth" min="1900-01-01" max={today()} defaultValue={item.birth||""} required/>
        <Field label="Famille connue de l’équipe ?"><FormSelect name="known" defaultValue={item.known} options={knownFamilyOptions}/></Field>
        {Object.entries(childOptions).map(([key,opts])=><Field key={key} label={{participation:"Participation",photo:"Photo",certificate:"Certificat",presence:"Présence"}[key]!}>
          <FormSelect name={key} defaultValue={item[key as keyof typeof childOptions]}
            options={opts.map(value=>({value,label:childProgress[value]}))}/></Field>)}
      </>:<><Field label="Couple coach"><Input name="coach" defaultValue={item.coach} maxLength={180}/></Field><DateField label="Échéance" name="due" defaultValue={item.due||""}/></>}
      <Field label="Prochaine action"><Input name="action" defaultValue={child?"":item.action} maxLength={180} required={!child}/></Field></DataForm>}
  </EditorDialog>;
}
