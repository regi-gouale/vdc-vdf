"use client";

import {useEffect,useState} from "react";
import {parseAsStringEnum,parseAsInteger,parseAsString,useQueryStates} from "nuqs";
import {IconAddressBook,IconChevronLeft,IconChevronRight,IconFileSpreadsheet,IconPlus,IconSearch} from "@tabler/icons-react";
import {api,ApiError} from "@/lib/api";
import {directoryApi,directoryPageSize,marriageYears,maxNameLength,splitChildren,type CoupleInput,type DirectoryCouple,type CoachedCouple} from "@/lib/couple-directory";
import {dateFr,today} from "@/lib/domain";
import {CoupleCoaching} from "./couple-coaching";
import {Tabs,TabsList,TabsTrigger,TabsContent} from "./ui/tabs";
import {CoupleImport} from "./couple-import";
import {DateField} from "./date-field";
import {EditorDialog} from "./editor-dialog";
import {DataForm,ErrorNotice,Field,text} from "./forms";
import {Cell,Table} from "./workspace";
import {notifySuccess} from "./ui/toast";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Empty,EmptyDescription,EmptyHeader,EmptyMedia,EmptyTitle} from "./ui/empty";
import {Input} from "./ui/input";
import {Skeleton} from "./ui/skeleton";
import {TableCell,TableRow} from "./ui/table";
import {Textarea} from "./ui/textarea";

type ListPage={total:number;groups?:{id:number|null;coach:string;total:number}[];couples?:(DirectoryCouple&Partial<Pick<CoachedCouple,"coach"|"lastDay"|"nextAction">>)[]};

type Panel="new"|"import"|DirectoryCouple|null;

function CoupleForm({couple,save}:{couple?:DirectoryCouple;save:(value:CoupleInput)=>Promise<void>}){
  return <DataForm label={couple?"Enregistrer":"Ajouter au répertoire"} onSubmit={form=>save({
    familyName:text(form,"familyName"),husband:text(form,"husband"),wife:text(form,"wife"),
    children:splitChildren(text(form,"children")),marriageDay:text(form,"marriageDay")||null,
  })}>
    <div className="grid items-end gap-4 lg:grid-cols-3">
      <Field label="Nom de famille"><Input name="familyName" defaultValue={couple?.familyName} maxLength={maxNameLength} required/></Field>
      <Field label="Prénom(s) de monsieur"><Input name="husband" defaultValue={couple?.husband} maxLength={maxNameLength} required/></Field>
      <Field label="Prénom(s) de madame"><Input name="wife" defaultValue={couple?.wife} maxLength={maxNameLength} required/></Field>
    </div>
    <DateField label="Date de mariage (facultative)" name="marriageDay" max={today()} defaultValue={couple?.marriageDay??""}/>
    <div className="space-y-1.5">
      <Field label="Prénoms des enfants"><Textarea name="children" rows={3} maxLength={3100}
        aria-describedby="directory-children-hint" defaultValue={couple?.children.join("\n")}/></Field>
      <p className="footnote" id="directory-children-hint">Un prénom par ligne, si vous les connaissez.</p>
    </div>
  </DataForm>;
}

export function CoupleDirectory({canCoach,memberId}:{canCoach:boolean;memberId:number}){
  const [{vue},setView]=useQueryStates({q:parseAsString,page:parseAsInteger,vue:parseAsStringEnum(["suivi","repertoire"]).withDefault("suivi")});
  if(!canCoach)return <DirectoryList memberId={memberId} coaching={false}/>;
  return <><h1>Vie de couple</h1><Tabs value={vue} onValueChange={value=>void setView({q:null,page:null,vue:value==="suivi"?"suivi":"repertoire"})}>
    <TabsList variant="line" aria-label="Vie de couple"><TabsTrigger value="suivi">Suivi des couples</TabsTrigger><TabsTrigger value="repertoire">Répertoire</TabsTrigger></TabsList>
    <TabsContent value="suivi">{vue==="suivi"&&<DirectoryList memberId={memberId} coaching/>}</TabsContent>
    <TabsContent value="repertoire">{vue==="repertoire"&&<DirectoryList memberId={memberId} coaching={false}/>}</TabsContent>
  </Tabs></>;
}

function DirectoryList({coaching,memberId}:{coaching:boolean;memberId:number}){
  const [{q,page,groupe},setQuery]=useQueryStates({groupe:parseAsString,q:parseAsString.withDefault(""),page:parseAsInteger.withDefault(1)});
  const activePage=Math.max(1,Math.min(page,100_000));
  const [panel,setPanel]=useState<Panel>(null);
  const [coachEditor,setCoachEditor]=useState<"add"|{id:number;name:string}|null>(null);
  const [version,setVersion]=useState(0);
  const [loaded,setLoaded]=useState<{key:string;data?:ListPage;error?:string}>();
  const coach=coaching&&groupe?.startsWith("coach:")?groupe.slice(6):null;
  const overview=coaching&&coach===null;
  function selectCoach(value:string|null){void setQuery({groupe:value===null?null:"coach:"+value,q:null,page:1});}
  const request=`${directoryApi}${coaching?"/suivi":""}?${new URLSearchParams({q:q.slice(0,100),page:String(activePage),...(overview?{vue:"coachs"}:coach!==null?{coach}:{})})}`;
  const key=`${request}/${version}`;
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(()=>{
      api<ListPage>(request).then(data=>{if(active)setLoaded({key,data});})
        .catch(error=>{if(active)setLoaded({key,error:error.message});});
    },q?180:0);
    return()=>{active=false;clearTimeout(timer);};
  },[request,key,q]);
  const result=loaded?.key===key?loaded:undefined;
  const data=result?.data;
  const pages=Math.max(1,Math.ceil((data?.total??0)/directoryPageSize));
  const hasSearch=q.trim().length>0;
  const currentDay=today();
  const couple=typeof panel==="object"&&panel!==null?panel:undefined;
  const refresh=()=>setVersion(previous=>previous+1);

  async function save(values:CoupleInput){
    try{
      if(couple)await api(`${directoryApi}/${couple.id}`,{...values,revision:couple.revision});
      else await api(directoryApi,values);
    }catch(error){
      if(couple&&error instanceof ApiError&&error.status===409)refresh();
      throw error;
    }
    if(!couple)void setQuery({q:values.familyName,page:1,...(coaching?{groupe:"coach:"}:{})});
    notifySuccess(couple?"Fiche mise à jour.":"Couple ajouté au répertoire.");
    refresh();
    setPanel(null);
  }

  return <>
    <header className={overview?"page-heading coach-heading":"page-heading"}>
      <div className="grid gap-2">
        {coaching&&!overview&&<Button variant="link" className="justify-self-start px-0" onClick={()=>selectCoach(null)}><IconChevronLeft aria-hidden/> Couples coachs</Button>}
        <h2>{overview?"Couples coachs":coaching?(coach?`Couples suivis par ${coach}`:"Couples sans coach"):"Familles"}</h2>
      </div>
      {overview&&<Button onClick={()=>setCoachEditor("add")}><IconPlus aria-hidden/> Ajouter un couple coach</Button>}
      {!coaching&&<div className="actions">
        <Button aria-label="Ajouter un couple" onClick={()=>setPanel("new")}><IconPlus aria-hidden/> Ajouter</Button>
        <Button variant="outline" onClick={()=>setPanel("import")}><IconFileSpreadsheet aria-hidden/> Importer Excel</Button>
      </div>}
    </header>
    <Card className={overview?"panel coach-table-panel":"panel"}>
      {(hasSearch||!data||data.total>0)&&<div className="heading items-center">
        <div className="relative w-full sm:max-w-sm">
          <IconSearch aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input type="search" className="pl-9" aria-label={overview?"Rechercher un couple coach":"Rechercher un couple"} placeholder={overview?"Rechercher un couple coach":"Rechercher par nom ou prénom"}
            maxLength={100} value={q} onChange={event=>void setQuery({q:event.target.value||null,page:1})}/>
        </div>
        {!overview&&!!data?.total&&<p role="status" className="self-center text-sm text-muted-foreground tabular-nums">{data.total} {data.total===1?"couple":"couples"}</p>}
      </div>}
      {!result?<div role="status" aria-label={overview?"Chargement des couples coachs":coaching?"Chargement des couples accompagnés":"Chargement du répertoire"}><Skeleton className="h-24 w-full"/></div>:
        result.error?<div className="stack"><ErrorNotice error={result.error}/><Button className="justify-self-start" variant="outline" onClick={refresh}>Réessayer</Button></div>:
        data?.groups?.length?<Table cols={["Couple coach","Couples accompagnés","Actions"]}>
          {data.groups.map(group=><TableRow key={group.id??"unassigned"} role="row">
            <TableCell role="cell"><Button variant="link" className="min-h-11 h-auto whitespace-normal px-0 text-left" onClick={()=>selectCoach(group.coach)}><span className="min-w-0 wrap-anywhere">{group.coach||"Couples sans coach"}</span> <IconChevronRight aria-hidden className="size-4 shrink-0"/></Button></TableCell>
            <TableCell role="cell" className="coach-count"><span>{group.total}</span><span className="coach-count-unit"> {group.total===1?"couple accompagné":"couples accompagnés"}</span></TableCell>
            <TableCell role="cell" className="coach-action">{group.id!==null&&<Button variant="ghost" aria-label={`Retirer ${group.coach} des couples coachs`} onClick={()=>setCoachEditor({id:group.id!,name:group.coach})}>Retirer</Button>}</TableCell>
          </TableRow>)}
        </Table>:data?.couples?.length?<Table cols={coaching?["Couple accompagné","Dernier échange","Prochaine action"]:["Nom de famille","Prénoms du couple","Enfants","Date de mariage","Années de mariage"]}>
          {data.couples.map(row=>{
            const years=row.marriageDay?marriageYears(row.marriageDay,currentDay):null;
            return <TableRow key={row.id} role="row">
              <TableCell role="cell" className="whitespace-normal">
                {!coaching&&<p className="font-medium">{row.familyName}</p>}
                <Button variant="link" className="h-auto min-h-11 whitespace-normal px-0 text-left wrap-anywhere md:min-h-9"
                  aria-label={`Ouvrir la fiche ${row.familyName}, ${row.husband} et ${row.wife}`} onClick={()=>setPanel(row)}>{coaching?`${row.husband} et ${row.wife} ${row.familyName}`:"Ouvrir"}</Button>
              </TableCell>
              {coaching?<>
              <Cell label="Dernier échange">{row.lastDay?dateFr(row.lastDay):"Aucun retour"}</Cell>
              <Cell label="Prochaine action">{row.nextAction||"—"}</Cell></>:<><Cell label="Prénoms du couple">{row.husband} et {row.wife}</Cell>
              <Cell label="Enfants">{row.children.length?row.children.join(", "):"—"}</Cell>
              <Cell label="Date de mariage">{row.marriageDay?dateFr(row.marriageDay):"Non renseignée"}</Cell>
              <Cell label="Années de mariage">{years===null?"—":years===0?"Moins d’un an":`${years} ${years===1?"an":"ans"}`}</Cell></>}
            </TableRow>;
          })}
        </Table>:<Empty><EmptyHeader>
          <EmptyMedia variant="icon"><IconAddressBook/></EmptyMedia>
          <EmptyTitle>{data?.total&&activePage>pages?"Cette page n’est plus disponible":hasSearch?(overview?"Aucun couple coach trouvé":"Aucun couple trouvé"):overview?"Aucun couple coach":coaching?(coach?"Aucun couple accompagné pour le moment":"Tous les couples ont un coach"):"Le répertoire est vide"}</EmptyTitle>
          <EmptyDescription>{data?.total&&activePage>pages?"Revenez à la page précédente.":hasSearch?"Essayez un autre nom ou prénom.":overview?"Ajoutez votre premier couple coach.":coaching?(coach?"Pour attribuer ce coach, ouvrez la fiche du couple à accompagner dans le suivi.":"Les nouveaux couples en attente d’un coach apparaîtront ici."):"Ajoutez un couple ou importez votre liste Excel."}</EmptyDescription>
        </EmptyHeader></Empty>}
      {data&&(pages>1||activePage>1)&&<nav aria-label="Pagination du répertoire" className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">Page {activePage} sur {pages}</span>
        <div className="actions">
          <Button variant="outline" aria-label="Page précédente" disabled={activePage<=1} onClick={()=>void setQuery({page:Math.min(activePage-1,pages)})}><IconChevronLeft aria-hidden/> Précédente</Button>
          <Button variant="outline" aria-label="Page suivante" disabled={activePage>=pages} onClick={()=>void setQuery({page:activePage+1})}>Suivante <IconChevronRight aria-hidden/></Button>
        </div>
      </nav>}
    </Card>
    {coachEditor&&<EditorDialog title={coachEditor==="add"?"Ajouter un couple coach":`Retirer ${coachEditor.name} des couples coachs ?`}
      description={coachEditor==="add"?"Vous pourrez ensuite choisir ce coach dans la fiche d’un couple à accompagner.":"Les dossiers suivis par ce coach passeront dans « Couples sans coach ». Vous y retrouverez tous les retours déjà consignés."}
      close={()=>setCoachEditor(null)}>
      <DataForm label={coachEditor==="add"?"Ajouter le couple coach":"Retirer le couple coach"} submitVariant={coachEditor==="add"?"default":"destructive"}
        secondaryAction={<Button type="button" variant="outline" onClick={()=>setCoachEditor(null)}>Annuler</Button>}
        onSubmit={async form=>{
          const adding=coachEditor==="add";
          const name=text(form,"name").trim();
          await api(directoryApi+"/coachs",adding?{action:"add",name}:{action:"remove",id:coachEditor.id});
          void setQuery({page:1,q:adding?name.slice(0,100):null});
          setCoachEditor(null);refresh();notifySuccess(adding?"Couple coach ajouté.":"Couple retiré de la liste des coachs.");
        }}>
        {coachEditor==="add"&&<Field label="Nom du couple coach"><Input name="name" placeholder="Ex. Anne et Paul Démo" required maxLength={180}/></Field>}
      </DataForm>
    </EditorDialog>}
    {couple&&coaching?<CoupleCoaching key={couple.id} memberId={memberId} couple={couple} close={()=>setPanel(null)} saved={refresh}/>:panel&&<EditorDialog
      title={panel==="import"?"Importer des couples":couple?`Famille ${couple.familyName}`:"Ajouter un couple"}
      description="Familles" close={()=>setPanel(null)}>
      {panel==="import"?<CoupleImport imported={refresh}/>:<CoupleForm couple={couple} save={save}/>}
    </EditorDialog>}
  </>;
}
