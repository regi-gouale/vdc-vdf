"use client";

import {useLayoutEffect,useRef,useState} from "react";
import {IconArrowLeft} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {poles,roles} from "@/lib/domain";
import type {TeamPerson} from "@/lib/types";
import {DataForm,Field,FormSelect,text} from "./forms";
import {MemberAvatar} from "./member-avatar";
import {TeamRoster} from "./team-roster";
import {Badge} from "./ui/badge";
import {Button} from "./ui/button";
import type {TeamData} from "./workspace";

type OrganizationProps={
  people:TeamPerson[];
  assignments:TeamData["assignments"];
};
const roleOptions=[{value:"",label:"Aucune affectation"},...roles.map(role=>({value:role,label:role}))];

export function TeamOrganization({people,assignments}:OrganizationProps){
  const leaders=[
    {label:"Responsable",person:people.find(person=>person.director)},
    {label:"Adjoint",person:people.find(person=>person.deputy)},
  ];
  return <>
    <ul aria-label="Coordination de l’équipe" className="grid gap-3 border-b bg-muted/55 px-4 py-4 sm:grid-cols-2 sm:gap-4">
      {leaders.map(({label,person})=><li key={label} className="flex min-w-0 items-center gap-3">
        {person&&<MemberAvatar person={person}/>}
        <div className="min-w-0">
          <p className="footnote">{label}</p>
          <p className="font-medium wrap-anywhere">{person?.name||"À pourvoir"}</p>
        </div>
      </li>)}
    </ul>
    <ul className="divide-y divide-border px-4">
      {poles.map(pole=>{
        const assigned=assignments.filter(row=>row.pole===pole)
          .sort((a,b)=>Number(a.role==="Membre")-Number(b.role==="Membre")||a.name.localeCompare(b.name,"fr"));
        return <li key={pole} className="grid min-w-0 gap-2 py-3.5 sm:py-4">
          <h3 className="text-sm">{pole}</h3>
          {assigned.length?<ul className="grid gap-2">
            {assigned.map(row=><li key={row.member_id} className="flex min-w-0 items-start justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">{row.name}</span>
              <Badge variant={row.role==="Membre"?"outline":"secondary"} className="shrink-0">{row.role}</Badge>
            </li>)}
          </ul>:<p className="footnote">{pole==="Événements"?"Coordination tournante":"À pourvoir"}</p>}
        </li>;
      })}
    </ul>
  </>;
}

export function OrganizationEditor({people,assignments,saved}:OrganizationProps&{saved:()=>Promise<void>}){
  const [target,setTarget]=useState<number>();
  const [drafts,setDrafts]=useState<Record<number,Record<string,string>>>({});
  const trigger=useRef<HTMLButtonElement>(null);
  const back=useRef<HTMLButtonElement>(null);
  const selected=people.find(person=>person.id===target);

  useLayoutEffect(()=>{
    if(target&&back.current){
      back.current.closest<HTMLElement>('[data-slot="dialog-body"]')?.scrollTo({top:0});
      back.current.focus({preventScroll:true});
    }else if(!target){
      trigger.current?.focus();
    }
  },[target]);

  return <>
    <div hidden={!!selected}>
      <TeamRoster people={people} assignments={assignments} choose={(id,button)=>{
        trigger.current=button;
        setTarget(id);
      }}/>
    </div>
    {selected&&<DataForm key={selected.id} label="Enregistrer les affectations" onSubmit={async form=>{
      await api("/equipe/organigramme",{target:selected.id,
        assignments:poles.flatMap((pole,i)=>text(form,"pole"+i)?[{pole,role:text(form,"pole"+i)}]:[])});
      await saved();
    }}>
      <Button ref={back} type="button" variant="link" className="min-h-11 w-fit px-0" onClick={()=>setTarget(undefined)}>
        <IconArrowLeft aria-hidden/> Retour aux membres
      </Button>
      <h3 className="wrap-anywhere">{selected.name}</h3>
      {poles.map((pole,i)=><Field key={pole} label={pole}>
        <FormSelect name={"pole"+i} value={drafts[selected.id]?.[pole]??
          assignments.find(row=>row.member_id===selected.id&&row.pole===pole)?.role??""}
          options={roleOptions} onValueChange={role=>setDrafts(previous=>({...previous,
            [selected.id]:{...previous[selected.id],[pole]:role??""},
          }))}/>
      </Field>)}
    </DataForm>}
  </>;
}
