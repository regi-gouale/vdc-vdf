"use client";

import {useEffect,useState} from "react";
import {parseAsInteger,parseAsString,useQueryStates} from "nuqs";
import {IconAddressBook,IconChevronLeft,IconChevronRight,IconFileSpreadsheet,IconPlus,IconSearch} from "@tabler/icons-react";
import {api,ApiError} from "@/lib/api";
import {directoryApi,directoryPageSize,marriageYears,maxNameLength,splitChildren,type CoupleInput,type DirectoryCouple,type DirectoryPage} from "@/lib/couple-directory";
import {dateFr,today} from "@/lib/domain";
import {CoupleImport} from "./couple-import";
import {DateField} from "./date-field";
import {EditorDialog} from "./editor-dialog";
import {DataForm,ErrorNotice,Field,text} from "./forms";
import {Cell,Table} from "./workspace";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Empty,EmptyDescription,EmptyHeader,EmptyMedia,EmptyTitle} from "./ui/empty";
import {Input} from "./ui/input";
import {Skeleton} from "./ui/skeleton";
import {TableCell,TableRow} from "./ui/table";
import {Textarea} from "./ui/textarea";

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

export function CoupleDirectory(){
  const [{q,page},setQuery]=useQueryStates({q:parseAsString.withDefault(""),page:parseAsInteger.withDefault(1)});
  const activePage=Math.max(1,Math.min(page,100_000));
  const [panel,setPanel]=useState<Panel>(null);
  const [version,setVersion]=useState(0);
  const [message,setMessage]=useState("");
  const [loaded,setLoaded]=useState<{key:string;data?:DirectoryPage;error?:string}>();
  const request=`${directoryApi}?${new URLSearchParams({q:q.slice(0,100),page:String(activePage)})}`;
  const key=`${request}/${version}`;
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(()=>{
      api<DirectoryPage>(request).then(data=>{if(active)setLoaded({key,data});})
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
    if(!couple)void setQuery({q:values.familyName,page:1});
    setMessage(couple?"Fiche mise à jour.":"Couple ajouté au répertoire.");
    refresh();
    setPanel(null);
  }

  return <>
    <header className="page-heading">
      <div><h1>Familles</h1></div>
      <div className="actions">
        <Button aria-label="Ajouter un couple" onClick={()=>setPanel("new")}><IconPlus aria-hidden/> Ajouter</Button>
        <Button variant="outline" onClick={()=>setPanel("import")}><IconFileSpreadsheet aria-hidden/> Importer Excel</Button>
      </div>
    </header>
    <div role="status" className={message?undefined:"sr-only"}>{message&&<p className="notice">{message}</p>}</div>
    <Card className="panel">
      {(hasSearch||!data||data.total>0)&&<div className="heading items-center">
        <div className="relative w-full sm:max-w-sm">
          <IconSearch aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input type="search" className="pl-9" aria-label="Rechercher un couple" placeholder="Rechercher par nom ou prénom"
            maxLength={100} value={q} onChange={event=>void setQuery({q:event.target.value||null,page:1})}/>
        </div>
        {!!data?.total&&<p role="status" className="self-center text-sm text-muted-foreground tabular-nums">{data.total} {data.total===1?"couple":"couples"}</p>}
      </div>}
      {!result?<div role="status" aria-label="Chargement du répertoire"><Skeleton className="h-24 w-full"/></div>:
        result.error?<div className="stack"><ErrorNotice error={result.error}/><Button className="justify-self-start" variant="outline" onClick={refresh}>Réessayer</Button></div>:
        data?.couples.length?<Table cols={["Nom de famille","Prénoms du couple","Enfants","Date de mariage","Années de mariage"]}>
          {data.couples.map(row=>{
            const years=row.marriageDay?marriageYears(row.marriageDay,currentDay):null;
            return <TableRow key={row.id} role="row">
              <TableCell role="cell" className="whitespace-normal">
                <p className="font-medium">{row.familyName}</p>
                <Button variant="link" className="min-h-11 px-0 md:min-h-9"
                  aria-label={`Ouvrir la fiche ${row.familyName}, ${row.husband} et ${row.wife}`} onClick={()=>setPanel(row)}>Ouvrir</Button>
              </TableCell>
              <Cell label="Prénoms du couple">{row.husband} et {row.wife}</Cell>
              <Cell label="Enfants">{row.children.length?row.children.join(", "):"—"}</Cell>
              <Cell label="Date de mariage">{row.marriageDay?dateFr(row.marriageDay):"Non renseignée"}</Cell>
              <Cell label="Années de mariage">{years===null?"—":years===0?"Moins d’un an":`${years} ${years===1?"an":"ans"}`}</Cell>
            </TableRow>;
          })}
        </Table>:<Empty><EmptyHeader>
          <EmptyMedia variant="icon"><IconAddressBook/></EmptyMedia>
          <EmptyTitle>{data?.total&&activePage>pages?"Cette page n’est plus disponible":hasSearch?"Aucun couple trouvé":"Le répertoire est vide"}</EmptyTitle>
          <EmptyDescription>{data?.total&&activePage>pages?"Revenez à la page précédente.":hasSearch?"Essayez un autre nom ou prénom.":"Ajoutez un couple ou importez votre liste Excel."}</EmptyDescription>
        </EmptyHeader></Empty>}
      {data&&(pages>1||activePage>1)&&<nav aria-label="Pagination du répertoire" className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">Page {activePage} sur {pages}</span>
        <div className="actions">
          <Button variant="outline" aria-label="Page précédente" disabled={activePage<=1} onClick={()=>void setQuery({page:Math.min(activePage-1,pages)})}><IconChevronLeft aria-hidden/> Précédente</Button>
          <Button variant="outline" aria-label="Page suivante" disabled={activePage>=pages} onClick={()=>void setQuery({page:activePage+1})}>Suivante <IconChevronRight aria-hidden/></Button>
        </div>
      </nav>}
    </Card>
    {panel&&<EditorDialog
      title={panel==="import"?"Importer des couples":couple?`Famille ${couple.familyName}`:"Ajouter un couple"}
      description="Familles" close={()=>setPanel(null)}>
      {panel==="import"?<CoupleImport imported={refresh}/>:<CoupleForm couple={couple} save={save}/>}
    </EditorDialog>}
  </>;
}
