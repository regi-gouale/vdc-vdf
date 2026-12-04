type CaseAddress={id:string;original_title?:string|null;address_number?:number|null};
export function coupleSlug(row:CaseAddress){
  if(!row.address_number)return null;
  const name=(row.original_title??"").toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"").replaceAll("œ","oe").replace(/[^a-z0-9]+/g,"-").slice(0,100).replace(/^-|-$/g,"");
  return (name||"couple")+"-"+row.address_number;
}
export function casePath(row:CaseAddress){
  const slug=coupleSlug(row);
  return slug?`/dossiers/${slug}/`:`/dossiers/?id=${encodeURIComponent(row.id)}`;
}
