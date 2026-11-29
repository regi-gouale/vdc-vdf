"use client";

import {useState} from "react";
import {IconChevronRight,IconSearch} from "@tabler/icons-react";
import {foldName} from "@/lib/couple-directory";
import type {TeamPerson} from "@/lib/types";
import {MemberAvatar} from "./member-avatar";
import {Button} from "./ui/button";
import {InputGroup,InputGroupAddon,InputGroupInput} from "./ui/input-group";
import type {TeamData} from "./workspace";

export function TeamRoster({people,assignments,choose}:{
  people:TeamPerson[];
  assignments:TeamData["assignments"];
  choose?:(id:number,trigger:HTMLButtonElement)=>void;
}){
  const [search,setSearch]=useState("");
  const query=foldName(search);
  const matches=people.filter(person=>foldName(person.name).includes(query));
  return <div className="stack">
    <InputGroup className="min-h-11">
      <InputGroupAddon><IconSearch aria-hidden/></InputGroupAddon>
      <InputGroupInput type="search" aria-label="Rechercher un membre" placeholder="Rechercher un membre"
        className="placeholder:text-foreground/80" maxLength={120} value={search} onChange={event=>setSearch(event.target.value)}/>
    </InputGroup>
    {matches.length?<ul className="divide-y divide-border">
      {matches.map(person=>{
        const leadership=person.director?"Responsable":person.deputy?"Adjoint":"";
        const roles=assignments.filter(assignment=>assignment.member_id===person.id)
          .map(assignment=>choose?`${assignment.pole} · ${assignment.role}`:assignment.pole);
        const details=[leadership,...roles].filter(Boolean).join(" · ");
        const identity=<>
          <MemberAvatar person={person}/>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left whitespace-normal">
            <span className="font-medium wrap-anywhere">{person.name}</span>
            {details&&<span className="text-sm font-normal text-muted-foreground wrap-anywhere">{details}</span>}
          </span>
        </>;
        return <li key={person.id} className="min-w-0">
          {choose?<Button type="button" variant="ghost" onClick={event=>choose(person.id,event.currentTarget)}
            className="h-auto min-h-12 w-full justify-start gap-3 rounded-lg px-2 py-2.5">
            {identity}<IconChevronRight aria-hidden className="text-muted-foreground"/>
          </Button>:<div className="flex min-w-0 items-center gap-3 py-2.5">{identity}</div>}
        </li>;
      })}
    </ul>:<p role="status" className="footnote">{query?"Aucun membre ne correspond à cette recherche.":"Aucun membre dans l’équipe."}</p>}
  </div>;
}
