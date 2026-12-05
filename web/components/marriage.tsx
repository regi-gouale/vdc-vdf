"use client";
import {foldName} from "@/lib/couple-directory";
import {MarriageEmpty} from "./marriage-empty";
import {Checkbox} from "./ui/checkbox";
import {useEffect,useLayoutEffect,useState} from "react";
import {IconChevronDown,IconUsers,IconExternalLink,IconCheck,IconCircleDot,IconArrowRight,IconSearch} from "@tabler/icons-react";
import Link from "next/link";
import {parseAsString,parseAsStringEnum,useQueryState,useQueryStates} from "nuqs";
import {createStore,useStore} from "zustand";
import {z} from "zod";
import {api} from "@/lib/api";
import type {DossierRow,Member} from "@/lib/types";
import type {Training} from "@/lib/marriage-session";
import type {Kind} from "@/lib/domain";
import {flowSchema,marriageItems,type MarriageKind,type Workflow} from "@/lib/marriage-flow";
import {TrainingPreparation} from "./training-preparation";
import {MarriageSession} from "./marriage-session";
import {Tabs,TabsList,TabsTrigger,TabsContent} from "./ui/tabs";
import {EditorDialog} from "./editor-dialog";
import {casePath,DataForm,ErrorNotice,Field,FormSelect} from "./forms";
import {CoupleIntakeMenu} from "./workspace";
import {Button,buttonVariants} from "./ui/button";
import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from "./ui/dropdown-menu";
import {Input} from "./ui/input";
import {Card} from "./ui/card";
const programs={fiances:"EP1MR · Fiancés",regularisation:"EP1MT · Régularisation"};
const parcoursQuery=parseAsStringEnum<MarriageKind>(["fiances","regularisation"]);
const parcoursCodes={fiances:"EP1MR",regularisation:"EP1MT"} as const;
const endpoint=(kind:MarriageKind)=>"/mariage/"+kind;

const marriageTab=z.enum(["couples","preparation","formation"]);
const tabQuery=parseAsStringEnum(marriageTab.options).withDefault("couples");

const navigationQuery={onglet:tabQuery,formationMariage:parseAsString,session:parseAsString,
  formationPreparation:parseAsString,formationSession:parseAsString};
const clearLegacy={formationPreparation:null,formationSession:null};

function useMarriageTab(){
  const [query,setQuery]=useQueryStates(navigationQuery,{history:"replace",scroll:false});
  const urlTab=query.onglet;
  const legacyFormation=urlTab==="formation"?query.formationSession??query.formationPreparation:query.formationPreparation??query.formationSession;
  const formation=query.formationMariage??legacyFormation;
  function selectFormation(name:string|null,session?:string|null){
    void setQuery({...clearLegacy,formationMariage:name,session:session===undefined&&name===formation?query.session:session??null});
  }
  const [store]=useState(()=>createStore<{tab:z.infer<typeof marriageTab>}>(()=>({tab:urlTab})));
  const tab=useStore(store,state=>state.tab);
  useLayoutEffect(()=>{store.setState({tab:urlTab});},[store,urlTab]);

  function selectTab(value:unknown){
    const parsed=marriageTab.safeParse(value);
    if(!parsed.success||parsed.data===tab)return;
    store.setState({tab:parsed.data});
    void setQuery({...clearLegacy,onglet:parsed.data,formationMariage:formation},{history:"push"});
  }
  return {tab,selectTab,formation,selectFormation,session:query.session};
}

function FlowEditor({workflow,kind,close,saved}:{workflow:Workflow;kind:MarriageKind;close:()=>void;saved:(flow:Workflow)=>void}){
  const [nodes,setNodes]=useState(workflow.nodes);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function save(){
    const valid=flowSchema.safeParse(nodes);
    if(!valid.success){setError("Chaque statut doit avoir un nom unique et des transitions valides.");return;}
    setBusy(true);
    try{await api(endpoint(kind),{nodes:valid.data,revision:workflow.revision});saved({nodes:valid.data,revision:workflow.revision+1});close();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <EditorDialog title={programs[kind]} description="Nommez les statuts et cochez les destinations autorisées depuis chacun. Une inscription commence toujours au statut Inscription." close={close}>
    <div className="grid gap-4">{nodes.map(node=><fieldset className="grid gap-2 rounded-lg border p-3" key={node.id}>
      <legend>{node.label||"Nouveau statut"}</legend>
      <Input aria-label="Nom du statut" value={node.label} disabled={node.id==="inscription"} maxLength={80}
        onChange={e=>setNodes(nodes.map(n=>n.id===node.id?{...n,label:e.target.value}:n))}/>
      <label className="grid gap-1 text-sm">Sous-étapes (séparées par +)<Input value={node.detail??""} maxLength={400} onChange={e=>setNodes(nodes.map(n=>n.id===node.id?{...n,detail:e.target.value}:n))}/></label>
      <span className="text-sm font-medium">Transitions autorisées</span>
      {nodes.filter(n=>n.id!==node.id).map(dest=><label key={dest.id} className="flex items-center gap-2 text-sm"><Checkbox checked={node.next.includes(dest.id)}
        onCheckedChange={checked=>setNodes(nodes.map(n=>n.id!==node.id?n:{...n,next:checked?[...n.next,dest.id]:n.next.filter(id=>id!==dest.id)}))}/>{dest.label}</label>)}
      {node.id!=="inscription"&&<Button variant="ghost" onClick={()=>setNodes(nodes.filter(n=>n.id!==node.id).map(n=>({...n,next:n.next.filter(id=>id!==node.id)})))}>Supprimer ce statut</Button>}
    </fieldset>)}
    <Button variant="outline" disabled={nodes.length>=40} onClick={()=>setNodes([...nodes,{id:crypto.randomUUID(),label:"",next:[]}])}>Ajouter un statut</Button>
    <ErrorNotice error={error}/><Button disabled={busy} onClick={save}>Enregistrer le parcours</Button></div>
  </EditorDialog>;
}

export function Marriage({member,cases,register,refresh}:{member:Member;cases:DossierRow[];register:(kind:Kind)=>void;refresh:()=>Promise<void>}){
  const [loadedCatalogue,setCatalogue]=useState<Pick<Training,"name"|"audience">[]>();
  const catalogue=loadedCatalogue??[];
  const formations=catalogue.map(f=>f.name);
  const [attach,setAttach]=useState<DossierRow>();
  const [editing,setEditing]=useState<MarriageKind>();
  const [flows,setFlows]=useState<Record<MarriageKind,Workflow>>();

  const {tab,selectTab,formation,selectFormation,session}=useMarriageTab();
  const [selected,select]=useQueryState("couple");
  const [parcours,setParcours]=useQueryState("parcours",parcoursQuery);
  const [search,setSearch]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    Promise.all([api<Workflow>(endpoint("fiances")),api<Workflow>(endpoint("regularisation"))]).then(([fiances,regularisation])=>{
      if(active)setFlows({fiances,regularisation});
    }).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[reload]);
  useEffect(()=>{
    let live=true;
    api<typeof catalogue>("/mariage/session?catalogue=1").then(rows=>{if(live)setCatalogue(rows);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[tab,reload]);
  const query=foldName(search);
  const formationCouples=cases.filter((r):r is DossierRow&{kind:MarriageKind}=>r.kind!=="enfants"
    &&(!formation||r.formation===formation));
  const counts={fiances:0,regularisation:0,tous:formationCouples.length};
  for(const couple of formationCouples)counts[couple.kind]++;
  const couples=formationCouples.filter(r=>(!parcours||r.kind===parcours)
    &&foldName(r.title+" "+programs[r.kind]).includes(query));
  const row=couples.find(r=>r.id===selected)??couples[0];
  const nodes=row&&flows?.[row.kind].nodes;
  const status=nodes?.find(n=>n.id===row.marriage_status);
  const previous=status&&status.id!=="inscription"?nodes?.find(node=>node.next.includes(status.id)):undefined;
  const checks:{status:string;item:string}[]=JSON.parse(row?.marriage_checks??"[]");
  const items=marriageItems(status?.detail);
  const completed=items.filter(item=>checks.some(c=>c.status===status?.id&&c.item===item));
  const remaining=items.length-completed.length;
  const canEdit=!!row&&(!!member.director||member.id===row.ref);
  async function update(payload:{status:string;item?:string;checked?:boolean}){
    setBusy(true);setError("");
    try{await api("/mariage/dossier/"+row.id,{revision:row.revision,...payload});await refresh();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <><header className="page-heading"><h1>Mariage</h1><div className="flex flex-wrap items-center gap-2">
    {!!member.director&&<DropdownMenu>
      <DropdownMenuTrigger disabled={!flows} render={<Button variant="outline"/>}>Configurer les parcours <IconChevronDown data-icon="inline-end" aria-hidden/></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onClick={()=>setEditing("fiances")}>Fiancés</DropdownMenuItem>
        <DropdownMenuItem onClick={()=>setEditing("regularisation")}>Régularisation</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>}
    <CoupleIntakeMenu register={register} label="Nouveau dossier"/></div></header>
    {!!member.director&&flows&&editing&&<FlowEditor kind={editing} workflow={flows[editing]}
      close={()=>setEditing(undefined)} saved={flow=>setFlows({...flows,[editing]:flow})}/>}
    <Tabs value={tab} onValueChange={selectTab}><TabsList className="h-auto max-w-full flex-wrap justify-start gap-y-2 [&>button]:flex-none" variant="line" aria-label="Activité mariage"><TabsTrigger value="couples">Suivi des couples</TabsTrigger><TabsTrigger value="preparation">Préparation de la formation</TabsTrigger><TabsTrigger value="formation">Session de formation</TabsTrigger></TabsList>
    <TabsContent value="preparation"><TrainingPreparation selected={formation} setSelected={selectFormation}/></TabsContent><TabsContent value="formation"><MarriageSession openPreparation={()=>selectTab("preparation")} formation={formation} session={session} selectFormation={selectFormation}/></TabsContent><TabsContent value="couples">
    {error&&<div><ErrorNotice error={error}/><Button variant="outline" onClick={()=>{setError("");setReload(v=>v+1);void refresh().catch(e=>setError(e.message));}}>Recharger le suivi</Button></div>}
    {!cases.some(c=>c.kind!=="enfants")&&!formation&&!error?<MarriageEmpty icon={<IconUsers/>} title="Aucun couple à suivre" description="Les dossiers des fiancés et des couples en régularisation apparaîtront ici après leur inscription.">
      {loadedCatalogue&&(formations.length?<CoupleIntakeMenu register={register} label="Inscrire un couple"/>:<Button variant="outline" onClick={()=>selectTab("preparation")}>Préparer une formation</Button>)}
    </MarriageEmpty>:<div className="grid items-start gap-4 md:grid-cols-[minmax(14rem,1fr)_2fr]">
      <section aria-label="Couples" className="min-w-0 rounded-xl border bg-card p-2">
    <div className="mx-1 mb-3 min-w-0"><Field label="Formation"><FormSelect value={formation??""} onValueChange={value=>selectFormation(value||null)}
      options={[{value:"",label:"Toutes les formations"},...Array.from(new Set([...formations,...(formation?[formation]:[])])).map(name=>({value:name,label:name}))]}/></Field></div>
      <div role="group" aria-label="Filtrer par parcours" className="mx-1 mb-2 flex flex-wrap rounded-lg bg-muted p-1">
        {([null,"fiances","regularisation"] as const).map(kind=><Button key={kind??"tous"} size="sm"
          variant="ghost" className="min-w-max flex-1 gap-1 rounded-md px-2 text-muted-foreground aria-pressed:bg-background aria-pressed:font-semibold aria-pressed:text-foreground" aria-pressed={parcours===kind}
          aria-label={`${kind?programs[kind]:"Tous les parcours"} (${counts[kind??"tous"]})`} onClick={()=>void setParcours(kind)}>
          {kind?parcoursCodes[kind]:"Tous"} <span className="text-xs tabular-nums">({counts[kind??"tous"]})</span></Button>)}
      </div>
      <div className="relative m-1 mb-2"><IconSearch size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
      <Input type="search" className="pl-9" aria-label="Rechercher un couple" placeholder="Nom du couple ou parcours…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <div className="max-h-64 overflow-auto md:max-h-[68vh]">{couples.map(r=><button key={r.id} aria-pressed={row.id===r.id} className="flex min-h-11 w-full items-center gap-3 border-b px-3 py-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary last:border-b-0 aria-pressed:rounded-lg aria-pressed:bg-primary/10" onClick={()=>void select(r.id)}>
        <span className="min-w-0 flex-1"><strong className="block break-words">{r.title}</strong>{!parcours&&<small className={r.kind==="fiances"?"text-pink-900 dark:text-pink-200":"text-sky-900 dark:text-sky-200"}>{programs[r.kind]}</small>}</span>
        {row.id===r.id&&<span className="couple-rings" aria-hidden="true"/>}</button>)}</div></section>
      {!row&&!error&&<MarriageEmpty icon={search.trim()?<IconSearch/>:<IconUsers/>} title={search.trim()?"Aucun couple trouvé":parcours?"Aucun couple en "+programs[parcours]:"Aucun couple inscrit à cette formation"} description={search.trim()?"Essayez un autre nom ou effacez votre recherche.":parcours?"Affichez les deux parcours pour élargir la liste.":"Les inscriptions à cette formation apparaîtront ici."}>
        {search.trim()?<Button variant="outline" onClick={()=>setSearch("")}>Effacer la recherche</Button>:parcours?<Button variant="outline" onClick={()=>void setParcours(null)}>Voir les deux parcours</Button>:<Button variant="outline" onClick={()=>selectFormation(null)}>Voir toutes les formations</Button>}
      </MarriageEmpty>}
      {row&&<section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5"><header className="grid gap-2 border-b pb-4 sm:flex sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1"><h2 className="text-xl font-bold">{row.title}</h2><p className="mt-1 text-sm text-muted-foreground">{programs[row.kind]}{!formation&&row.formation&&" · "+row.formation} · Référent : {row.ref_name}</p></div>
        <Link className={buttonVariants({variant:"outline",className:"min-h-11 justify-self-start sm:min-h-8"})} href={casePath(row)}><IconExternalLink/>Ouvrir le dossier</Link></header>

        {!row.formation&&(!!member.director||member.id===row.ref)&&<Button variant="outline" className="mt-3" onClick={()=>setAttach(row)}>Rattacher à une formation</Button>}
        {attach&&<EditorDialog title="Rattacher à une formation" description={attach.title} close={()=>setAttach(undefined)}>
          {catalogue.some(f=>f.audience==="both"||f.audience===attach.kind)?<DataForm label="Rattacher le dossier" onSubmit={async form=>{
            await api("/mariage/dossier/"+attach.id,{action:"attach-training",formation:form.get("formation"),revision:attach.revision});
            setAttach(undefined);await refresh().catch(e=>setError(e.message));
          }}>
            <Field label="Formation de rattachement"><FormSelect required name="formation" placeholder="Choisir une formation"
              options={catalogue.filter(f=>f.audience==="both"||f.audience===attach.kind).map(f=>({value:f.name,label:f.name}))}/></Field>
          </DataForm>:<p>Aucune formation disponible pour ce parcours.</p>}
        </EditorDialog>}
        {!flows&&!error&&<p role="status" className="footnote mt-4">Chargement du parcours…</p>}
        <ol aria-label="Parcours du couple" className="marriage-timeline" aria-live="polite">
          {previous&&<li data-state="previous"><IconCheck/><div><small>Étape précédente</small><strong>{previous.label}</strong></div></li>}
          {status&&<li data-state="current" aria-current="step"><IconCircleDot/><div><small className="font-semibold">Étape actuelle</small><h3 className="text-xl font-bold">{status.label}</h3>{!!items.length&&<details key={row.id+":"+status.id} open={remaining>0} className="mt-2 w-full">
            <summary className="cursor-pointer rounded-sm py-1 text-sm">{remaining===0?"Toutes les sous-étapes sont validées":remaining===1?"1 sous-étape à valider":`${remaining} sous-étapes à valider`}</summary>
            <fieldset aria-label="Sous-étapes" className="mt-1 grid gap-1">
            {items.map(item=><label key={item} className="flex min-h-11 items-center gap-2 rounded-sm py-1 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary sm:min-h-8"><Checkbox
              checked={completed.includes(item)} disabled={busy||!canEdit}
              onCheckedChange={checked=>void update({status:status.id,item,checked})}/><span className={completed.includes(item)?"text-muted-foreground":undefined}>{item}</span></label>)}</fieldset></details>}</div></li>}
          {nodes?.filter(n=>status?.next.includes(n.id)).map(n=>{
            const needsApproval=n.id==="etape-5"&&row.decision!=="approved";
            const needsClosure=n.id==="etape-6"&&row.stage!==6;
            const ready=!remaining&&!needsApproval&&!needsClosure;
            return <li key={n.id}><IconArrowRight/><div>
              <small>{ready?"Étape suivante disponible":"Étape suivante"}</small><strong>{n.label}</strong>
              {remaining>0&&<p>{remaining===1?"Validez la dernière sous-étape de l’étape actuelle.":`Validez les ${remaining} sous-étapes restantes de l’étape actuelle.`}</p>}
              {needsApproval&&<p>Faites consigner l’accord des pasteurs dans le dossier du couple.</p>}
              {needsClosure&&<p>Vérifiez l’attestation de mariage civil et consignez la clôture dans le dossier.</p>}
              {canEdit?<Button disabled={busy||!ready} className="h-auto min-h-11 sm:min-h-8 max-w-full whitespace-normal break-words py-1" variant={ready?"default":"outline"} size="sm" onClick={()=>void update({status:n.id})}>Passer à « {n.label} »</Button>:
                <p>Le référent ou le responsable peut faire avancer ce dossier.</p>}
              {n.detail&&<details className="mt-1 text-sm text-muted-foreground"><summary className="cursor-pointer py-1">À prévoir à cette étape</summary><p>{n.detail}</p></details>}
            </div></li>;
          })}
        </ol>{status&&!status.next.length&&<p className="footnote mt-3">Aucune étape suivante prévue dans ce parcours.</p>}
      </section>}</div>}</TabsContent></Tabs></>;
}
