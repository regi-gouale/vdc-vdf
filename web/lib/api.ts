export class ApiError extends Error {
  constructor(message:string, public status:number) { super(message); }
}
export async function api<T>(path:string, data?:unknown):Promise<T> {
  const response = await fetch("/api/vdc"+path, data===undefined ? {cache:"no-store"} : {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),
  }).catch(()=>{
    throw new ApiError("Connexion au service impossible. Vérifiez votre réseau et réessayez.",0);
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok) throw new ApiError(result?.error || "Cette action n’a pas abouti. Réessayez.",response.status);
  if(result===null)throw new ApiError("Le service a renvoyé une réponse inattendue. Réessayez.",502);
  return result as T;
}
