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
    <ul aria-label="Coordination de l’équipe" className="grid gap-3 border-y border-border py-3 sm:grid-cols-2 sm:gap-4">
      {leaders.map(({label,person})=><li key={label} className="flex min-w-0 items-center gap-3">
        {person&&<MemberAvatar person={person}/>}
        <div className="min-w-0">
          <p className="footnote">{label}</p>
          <p className="font-medium wrap-anywhere">{person?.name||"À pourvoir"}</p>
        </div>
      </li>)}
    </ul>
    <ul className="divide-y divide-border">
      {poles.map(pole=>{
        const assigned=assignments.filter(row=>row.pole===pole)
          .sort((a,b)=>Number(a.role==="Membre")-Number(b.role==="Membre")||a.name.localeCompare(b.name,"fr"));
        return <li key={pole} className="grid min-w-0 gap-1.5 py-3">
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
    {selected&&<MemberRolesForm key={selected.id} person={selected} assignments={assignments} saved={saved}
      draft={drafts[selected.id]??{}} updateDraft={(pole,role)=>setDrafts(previous=>({...previous,
        [selected.id]:{...previous[selected.id],[pole]:role},
      }))}>
      <Button ref={back} type="button" variant="link" className="min-h-11 w-fit px-0" onClick={()=>setTarget(undefined)}>
        <IconArrowLeft aria-hidden/> Choisir un autre membre
      </Button>
      <h3 className="wrap-anywhere">{selected.name}</h3>
    </MemberRolesForm>}
  </>;
}

export function MemberRolesForm({person,assignments,saved,draft,updateDraft,children}:{
  person:TeamPerson;assignments:OrganizationProps["assignments"];saved:()=>Promise<void>;
  draft?:Record<string,string>; updateDraft?:(pole:string,role:string)=>void;children?:React.ReactNode;
}){
  const currentRoles=new Map(assignments.filter(row=>row.member_id===person.id).map(row=>[row.pole,row.role]));
  return <DataForm label="Enregistrer les affectations" onSubmit={async form=>{
    await api("/equipe/organigramme",{target:person.id,
      assignments:poles.flatMap((pole,i)=>text(form,"pole"+i)?[{pole,role:text(form,"pole"+i)}]:[])});
    await saved();
  }}>
    {children}
    {poles.map((pole,i)=>{
      const currentRole=currentRoles.get(pole)??"";
      const fieldValue=updateDraft?{
        value:draft?.[pole]??currentRole,onValueChange:(role:string|null)=>updateDraft(pole,role??""),
      }:{defaultValue:currentRole};
      return <Field key={pole} label={pole}>
        <FormSelect name={"pole"+i} options={roleOptions} {...fieldValue}/>
      </Field>;
    })}
  </DataForm>;
}

export function MemberDetails({person,assignments,canManage,saved}:{
  person:TeamPerson;assignments:OrganizationProps["assignments"];canManage:boolean;saved:()=>Promise<void>;
}){
  const leadership=person.director?"Responsable":person.deputy?"Adjoint":"";
  const memberRoles=poles.flatMap(pole=>assignments.filter(row=>row.member_id===person.id&&row.pole===pole));
  return <div className="grid gap-4">
    <div className="flex min-w-0 items-center gap-3">
      <MemberAvatar person={person} className="size-12"/>
      <div className="min-w-0">
        {leadership&&<p className="font-medium">{leadership}</p>}
        {person.email&&<p className="wrap-anywhere text-sm text-muted-foreground">{person.email}</p>}
      </div>
    </div>
    <h3>Rôles par pôle</h3>
    {canManage?<MemberRolesForm person={person} assignments={assignments} saved={saved}/>:
      memberRoles.length?<dl className="divide-y border-y">{memberRoles.map(row=><div key={row.pole} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
        <dt>{row.pole}</dt><dd className="text-muted-foreground">{row.role}</dd>
      </div>)}</dl>:<p className="footnote">Aucun rôle attribué dans les pôles.</p>}
  </div>;
}
