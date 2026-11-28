const sha=process.env.VDC_RELEASE_SHA;
const site=process.env.VDC_APP_ORIGIN;
const mode=process.argv[2];
const isHttpsOrigin=value=>URL.canParse(value)&&value.startsWith("https://")&&new URL(value).origin===value;
if(!["preflight","site","monitor"].includes(mode))throw Error("Mode de vérification inconnu.");
if(mode!=="monitor"&&!/^[a-f0-9]{40}$/.test(sha||""))throw Error("SHA de livraison manquant.");
if(!isHttpsOrigin(site))throw Error("VDC_APP_ORIGIN doit être une origine HTTPS canonique.");

if(mode==="preflight"){
  for(const name of ["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_API_TOKEN"]){
    if(!process.env[name]?.trim())throw Error(`${name} est manquant.`);
  }
  const hook=URL.parse(process.env.VERCEL_PRODUCTION_HOOK);
  if(hook?.origin!=="https://api.vercel.com"||!/^\/v1\/integrations\/deploy\/[^/]+\/[^/]+$/.test(hook.pathname)||hook.username||hook.password)
    throw Error("VERCEL_PRODUCTION_HOOK doit être l’URL du Deploy Hook Vercel.");
  console.log("Configuration de livraison vérifiée.");
  process.exit(0);
}

const get=path=>fetch(new URL(path,site),{signal:AbortSignal.timeout(7000)});
const check=async()=>{
  const [health,release,page]=await Promise.all([get("/api/health"),get("/release.json"),get("/")]);
  if(!health.ok||!release.ok||!page.ok||!page.headers.get("content-type")?.includes("text/html"))
    throw Error("La livraison Vercel ou sa connexion à D1 est indisponible.");
  const api=await health.json();
  if(!api.ready||!(/^[a-f0-9]{40}$/).test(api.release)||(await release.json()).commit!==api.release||mode==="site"&&api.release!==sha)
    throw Error("Vercel ne sert pas le commit attendu.");
};

for(let i=0;;i++){
  try{await check();break;}
  catch(error){if(i>=(mode==="monitor"?2:23))throw error;await new Promise(resolve=>setTimeout(resolve,5000));}
}
console.log(sha?"Livraison vérifiée · "+sha:"Vercel et D1 répondent.");
