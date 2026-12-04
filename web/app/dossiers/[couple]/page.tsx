import {Suspense} from "react";
import {Workspace} from "@/components/workspace";

export const metadata={title:"Dossier du couple · VDC / VDF"};

export default async function CouplePage({params}:{params:Promise<{couple:string}>}){
  const {couple}=await params;
  return <Suspense fallback={<p>Chargement du dossier…</p>}><Workspace path={["dossiers",couple]}/></Suspense>;
}
