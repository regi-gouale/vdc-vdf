import type {ReactNode} from "react";
import {Empty,EmptyDescription,EmptyHeader,EmptyMedia} from "./ui/empty";

export function MarriageEmpty({icon,title,description,children}:{icon:ReactNode;title:string;description:string;children:ReactNode}){
  return <Empty className="min-h-64 rounded-xl border border-solid bg-card px-5 py-10 sm:min-h-72">
    <EmptyHeader>
      <EmptyMedia variant="icon" aria-hidden className="bg-primary/10 text-primary">{icon}</EmptyMedia>
      <h2 className="text-xl">{title}</h2>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {children}
  </Empty>;
}
