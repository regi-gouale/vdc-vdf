"use client";
import {useState} from "react";
import {organisationFields,organisationSchema} from "@/lib/marriage-organisation";
import type {CaseDetail} from "@/lib/types";
import {DataForm,Field} from "./forms";
import {Button} from "./ui/button";
import {Card} from "./ui/card";
import {Textarea} from "./ui/textarea";
import {EditorDialog} from "./editor-dialog";

const sections=[
  {title:"Accompagnement en formation",owner:"Le responsable attribue le couple coach et organise le suivi. Le référent établit le bilan et le responsable ou son adjoint recueille l’avis du coach pour les pasteurs.",keys:["formation","coaching","entretiens"]},
  {title:"Coordination de la bénédiction",owner:"Après validation, le référent informe le couple. L’équipe centralise les réponses du Google Form et les rappels sur le groupe WhatsApp des fiancés validés.",keys:["invites","coordination","cortege","musique","images"]},
  {title:"Déroulé et logistique",owner:"Les pasteurs désignent le modérateur et le prédicateur et valident le déroulé. Le référent leur transmet le lieu, les horaires et le programme.",keys:["deroule","logistique"]},
  {title:"Clôture et débriefing",owner:"L’équipe classe l’attestation de la mairie et relève les difficultés et améliorations après la cérémonie.",keys:["cloture"]},
] as const;
export function MarriageOrganisation({item,save}:{item:CaseDetail;save:(values:Record<string,string>)=>Promise<void>}){
  const [edit,setEdit]=useState<number>();
  const values=organisationSchema.parse(JSON.parse(item.marriage_organisation??"{}"));
  return <Card className="panel"><h2>Carnet de suivi du couple</h2>{sections.map((s,i)=><details key={s.title} className="details-panel"><summary>{s.title}</summary>
    <p className="footnote">{s.owner}</p><dl className="my-3 grid gap-2">{s.keys.filter(k=>values[k]).map(k=><div key={k}><dt className="text-sm font-semibold">{organisationFields[k]}</dt><dd className="whitespace-pre-wrap">{values[k]}</dd></div>)}</dl>
    {!s.keys.some(k=>values[k])&&<p className="footnote mb-2">Aucune information consignée.</p>}{item.editable&&<Button variant="outline" onClick={()=>setEdit(i)}>Renseigner cette rubrique</Button>}</details>)}
    {edit!==undefined&&<EditorDialog title={sections[edit].title} description={item.title} close={()=>setEdit(undefined)}><DataForm onSubmit={async form=>{
      await save(Object.fromEntries(sections[edit].keys.map(k=>[k,String(form.get(k)??"")])));setEdit(undefined);
    }}>{sections[edit].keys.map(k=><Field key={k} label={organisationFields[k]}><Textarea name={k} rows={3} maxLength={4000} defaultValue={values[k]??""}/></Field>)}</DataForm></EditorDialog>}</Card>;
}
