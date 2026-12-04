import {z} from "zod";
export const flowSchema=z.array(z.object({
  id:z.string().regex(/^[a-z0-9-]{1,48}$/),label:z.string().trim().min(1).max(80),
  detail:z.string().trim().max(400).optional(),
  next:z.array(z.string()).max(40),
})).min(1).max(40).refine(nodes=>{
  const ids=new Set(nodes.map(n=>n.id));
  return ids.size===nodes.length && nodes[0].id==="inscription" && nodes[0].label==="Inscription"
    && nodes.every(n=>n.next.every(id=>id!==n.id&&ids.has(id)))
    && new Set(nodes.map(n=>n.label.toLocaleLowerCase("fr"))).size===nodes.length;
},"Vérifiez les libellés, les transitions et le statut initial Inscription.");
export type Flow=z.infer<typeof flowSchema>;
export type MarriageKind="fiances"|"regularisation";
export type Workflow={revision:number;nodes:Flow};

export function marriageItems(detail=""):string[]{
  const text=detail==="Déroulement des sessions et accompagnement"?"Déroulement des sessions + Accompagnement":detail;
  return [...new Set(text.split(/[+\n]/).map(item=>item.trim()).filter(Boolean))];
}
