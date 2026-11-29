"use client";
import {useState} from "react";
import {parseAsStringEnum,useQueryState} from "nuqs";
import Link from "next/link";
import {IconCalendarEvent,IconPlus,IconPrinter} from "@tabler/icons-react";
import {TableRow} from "./ui/table";
import {Tabs, TabsList, TabsTrigger, TabsContent} from "./ui/tabs";
import {Badge} from "./ui/badge";
import {api} from "@/lib/api";
import {ageAt,canEditCase,childOptions,childProgress,dateFr,today} from "@/lib/domain";
import type {DossierRow,Member} from "@/lib/types";
import {casePath,DataForm,Field,FormSelect} from "./forms";
import {Checkbox} from "./ui/checkbox";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Cell,NameCell,Table,type TeamData} from "./workspace";
import {Ceremonies,CeremonyCreateButton,CeremonyEditor} from "./ceremonies";

export function Children({cases,team,member,refresh,register}:{cases:DossierRow[];team:TeamData;member:Member;refresh:()=>Promise<void>;register:(id:string)=>void}){
  const [ceremony,setCeremony]=useQueryState("ceremonie");
  const [view,setView]=useQueryState("vue",parseAsStringEnum(["jour-j","ceremonies"]));
  const [from]=useQueryState("depuis");
  const [creating,setCreating]=useState(false);
  const [notice,setNotice]=useState("");
  const currentDay=today();
  const event=team.ceremonies.find(c=>c.id===ceremony)
    ??team.ceremonies.find(c=>c.day>=currentDay)
    ??team.ceremonies.at(-1);
  const past=event&&event.day<currentDay;
  const canRegister=event&&event.open&&!past;
  const rows=cases.filter(row=>row.kind==="enfants"&&row.event_id===event?.id).sort((a,b)=>a.title.localeCompare(b.title,"fr"));
  const confirmed=rows.filter(row=>row.participation==="confirmed");
  if(view==="ceremonies")return <Ceremonies events={team.ceremonies} canManage={team.manage}
    refresh={refresh} back={()=>void setView(null)} fromForms={from==="formulaires"}/>;
  return <>
    <header className="grid gap-4 child-heading">
      <div className="page-heading">
        <h1>Présentation des enfants</h1>
        <CeremonyCreateButton canManage={team.manage} open={()=>{setNotice("");setCreating(true);}}/>
      </div>
      <div className="page-heading">
        {team.ceremonies.length>1?<div className="w-full sm:w-72"><Field label="Cérémonie"><FormSelect value={event?.id??null} onValueChange={value=>void setCeremony(value)}
        options={team.ceremonies.map(c=>({value:c.id,label:`${dateFr(c.day)} · ${c.place}${c.day<currentDay?" (passée)":""}`}))}/></Field></div>:
        event&&<p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <IconCalendarEvent className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden/>
          <span><strong className="font-medium text-foreground">{dateFr(event.day)}</strong> · {event.place}</span>
        </p>}
        <div className="actions">
          {canRegister&&<Button aria-label="Inscrire une famille" onClick={()=>register(event.id)}><IconPlus aria-hidden/> Inscrire</Button>}
          {event&&!canRegister&&<Badge variant="outline">{past?"Cérémonie passée":"Inscriptions fermées"}</Badge>}
          <Button variant="outline" aria-label={team.manage?"Gérer les cérémonies":"Voir les cérémonies"}
            onClick={()=>{setNotice("");void setView("ceremonies");}}>Cérémonies</Button>
        </div>
      </div>
    </header>
    {notice&&<p className="notice no-print" role="status">{notice}</p>}
    {team.manage&&creating&&<CeremonyEditor refresh={refresh} close={()=>setCreating(false)} saved={async id=>{
      await Promise.all([setCeremony(id),setView(null)]);
      setCreating(false);
      setNotice("Cérémonie créée.");
    }}/>}
    {event?<Tabs value={view==="jour-j"?"jour-j":"preparation"} onValueChange={value=>void setView(value==="jour-j"?"jour-j":null)}>
      <TabsList aria-label="Vue de la cérémonie" className="w-full sm:w-fit"><TabsTrigger value="preparation">Préparation</TabsTrigger><TabsTrigger value="jour-j">Liste du jour J</TabsTrigger></TabsList>
      {view==="jour-j"?<TabsContent value="jour-j" className="stack">
        <Card className="panel no-print"><h2>Pointage des enfants</h2>
          {confirmed.length>0&&<p className="footnote">Enfants confirmés, par ordre alphabétique.</p>}
          {confirmed.length?confirmed.map(row=><div className="roll-row" key={row.id}><Link className="case-link" href={casePath(row.id)}>{row.title}</Link>
            {canEditCase(member,row.ref)?<AttendanceForm key={row.id+":"+row.revision} row={row} refresh={refresh}/>:
              <p><Badge variant="secondary">{childProgress[row.presence]}</Badge> <Badge variant="secondary">{childProgress[row.certificate]}</Badge></p>}
          </div>):<p className="footnote">{member.director?"Aucune participation confirmée pour cette cérémonie.":"Aucune participation confirmée dans vos dossiers."} Retrouvez les inscriptions dans « Préparation ».</p>}</Card>
        <Card className="panel print-list"><div className="heading items-center">
          <div><h2>Liste d’appel</h2><p className="hidden print:block">{dateFr(event.day)} · {event.place}</p></div>
          <Button className="no-print" variant="outline" aria-label="Imprimer la liste d’appel" onClick={()=>window.print()}><IconPrinter aria-hidden/> Imprimer</Button>
        </div>
          {confirmed.length?<ul className="divide-y">{confirmed.map(row=><li className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2" key={row.id}>
            <span>{row.title}</span><span className="footnote">{childProgress[row.presence]}</span>
          </li>)}</ul>:<p className="footnote">La liste d’appel est prête dès la confirmation des participations.</p>}
        </Card>
      </TabsContent>:<TabsContent value="preparation"><Card className="panel">
        {rows.length?<Table cols={["Enfant","Âge le jour J","Participation","Photo","Certificat"]}>{rows.map(row=>{
          const age=row.birth?ageAt(row.birth,event.day):null;
          return <TableRow key={row.id} role="row"><NameCell row={row}/><Cell label="Âge le jour J">{age?.label}{age?.check&&<small className="attention">À vérifier</small>}</Cell>
          <Cell label="Participation"><Badge variant="outline" className={row.participation==="confirmed"?"status-good":"status-warning"}>{childProgress[row.participation]}</Badge></Cell>
          <Cell label="Photo"><Badge variant="secondary">{childProgress[row.photo]}</Badge></Cell><Cell label="Certificat"><Badge variant="secondary">{childProgress[row.certificate]}</Badge></Cell></TableRow>;
        })}</Table>:<><h2>Inscriptions</h2><p className="footnote">{member.director?"Aucun dossier enfant pour cette cérémonie.":"Aucun dossier enfant ne vous est affecté pour cette cérémonie."}</p></>}
        {rows.length>0&&<p className="footnote">L’âge est calculé au jour de la cérémonie. Dès 2 ans, le dossier est à vérifier.</p>}</Card></TabsContent>}
    </Tabs>:<p className="notice">Aucune cérémonie programmée.</p>}
  </>;
}

function AttendanceForm({row,refresh}:{row:DossierRow;refresh:()=>Promise<void>}){
  const [presence,setPresence]=useState(row.presence);
  const [given,setGiven]=useState(row.certificate==="given");
  return <DataForm label="Enregistrer le pointage" onSubmit={async()=>{
    await api(`/dossiers/${row.id}/presence`,{presence,given,revision:row.revision});
    await refresh();
  }}>
    <Field label="Présence"><FormSelect value={presence} onValueChange={value=>{
      setPresence(value??"unmarked");
      if(value!=="present")setGiven(false);
    }} options={childOptions.presence.map(value=>({value,label:childProgress[value]}))}/></Field>
    <div className="grid gap-1">
      <label className="check-inline"><Checkbox disabled={presence!=="present"} checked={given} onCheckedChange={setGiven}/> Certificat remis</label>
      {presence!=="present"&&<p className="footnote">Indiquez « Présent » pour noter la remise du certificat.</p>}
    </div>
  </DataForm>;
}
