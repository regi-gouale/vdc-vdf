"use client";

import type {TeamPerson} from "@/lib/types";
import {Avatar,AvatarFallback,AvatarImage} from "./ui/avatar";

type AvatarPerson=Pick<TeamPerson,"id"|"name"|"photo_version">;

export function MemberAvatar({person,preview,className,size}:{
  person:AvatarPerson; preview?:string; className?:string; size?:"sm"|"default"|"lg";
}){
  const initials=person.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toLocaleUpperCase("fr");
  const src=preview||(person.photo_version? `/api/vdc/equipe/photo/${person.id}?v=${person.photo_version}`:undefined);
  return <Avatar aria-hidden size={size} className={className}>
    {src&&<AvatarImage key={src} src={src} alt=""/>}
    <AvatarFallback>{initials}</AvatarFallback>
  </Avatar>;
}
