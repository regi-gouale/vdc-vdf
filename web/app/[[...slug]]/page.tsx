import {Suspense} from "react";
import type {Metadata} from "next";
import {Workspace} from "@/components/workspace";
import {kindSchema,programs} from "@/lib/domain";

const pageTitles:Record<string,string>={
  "admin-com":"Admin et Com",departement:"Vie du département","ma-photo":"Ma photo",connexion:"Connexion",invitation:"Invitation",couples:"Formations","repertoire-couples":"Familles",
  dossiers:"Dossier","jour-j":"Liste du jour J",enfants:"Présentation des enfants",
  formulaires:"Formulaires",equipe:"Équipe",parametres:"Paramètres",inscriptions:"Inscriptions",
};

export async function generateMetadata({params}:{params:Promise<{slug?:string[]}>}):Promise<Metadata>{
  const [section,form]=(await params).slug??[];
  const kind=kindSchema.safeParse(form);
  const title=section==="inscriptions"&&kind.success?programs[kind.data]:pageTitles[section]??"Accueil";
  return {title:`${title} · VDC / VDF`};
}

export function generateStaticParams(){
  return [[],["admin-com"],["departement"],["ma-photo"],["connexion"],["invitation"],["couples"],["repertoire-couples"],["dossiers"],["jour-j"],["enfants"],["formulaires"],["equipe"],["parametres"],["inscriptions"],["inscriptions","fiances"],["inscriptions","regularisation"],["inscriptions","enfants"]].map(slug=>({slug}));
}
export const dynamicParams=false;
export default async function Page({params}:{params:Promise<{slug?:string[]}>}){
  return <Suspense fallback={<main><p>Chargement…</p></main>}><Workspace path={(await params).slug??[]}/></Suspense>;
}
