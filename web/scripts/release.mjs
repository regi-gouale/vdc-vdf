const sha=process.env.VDC_RELEASE_SHA||process.env.VERCEL_GIT_COMMIT_SHA;
const worker=process.env.VDC_API_ORIGIN;
const site=process.env.VDC_APP_ORIGIN;
const key=process.env.VDC_GATEWAY_SECRET;
const mode=process.argv[2];
const isHttpsOrigin=value=>URL.canParse(value)&&value.startsWith("https://")&&new URL(value).origin===value;
if(!["preflight","worker","site","monitor"].includes(mode))throw Error("Mode de vérification inconnu.");
if(mode!=="monitor"&&!/^[a-f0-9]{40}$/.test(sha||""))throw Error("SHA de livraison manquant.");
if(!isHttpsOrigin(worker))throw Error("VDC_API_ORIGIN doit être une origine HTTPS canonique.");
if(mode!=="worker"&&!isHttpsOrigin(site))throw Error("VDC_APP_ORIGIN doit être une origine HTTPS canonique.");
if(!key||key.length<32)throw Error("VDC_GATEWAY_SECRET doit contenir au moins 32 caractères.");
if(mode==="preflight"){
  if(worker===site)throw Error("Le Worker et le site doivent avoir des origines distinctes.");
  for(const name of ["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_API_TOKEN"]){
    if(!process.env[name]?.trim())throw Error(`${name} est manquant.`);
  }
  const hook=URL.parse(process.env.VERCEL_PRODUCTION_HOOK);
  if(hook?.origin!=="https://api.vercel.com"||!/^\/v1\/integrations\/deploy\/[^/]+\/[^/]+$/.test(hook.pathname)||hook.username||hook.password)
    throw Error("VERCEL_PRODUCTION_HOOK doit être l’URL du Deploy Hook Vercel.");
  console.log("Configuration de livraison vérifiée.");
  process.exit(0);
}
const check=async()=>{
  const health=await fetch(new URL("/api/health",worker),{headers:{"x-vdc-gateway":key},redirect:"error",signal:AbortSignal.timeout(7000)});
  if(!health.ok)throw Error("Le Worker n’est pas prêt.");
  const api=await health.json();
  if(!api.ready||!(/^[a-f0-9]{40}$/).test(api.release)||mode!=="monitor"&&api.release!==sha)throw Error("Le Worker ne sert pas le commit attendu.");
  if(mode==="site"||mode==="monitor"){
    const [siteHealth,release,page]=await Promise.all([
      fetch(new URL("/api/health",site),{signal:AbortSignal.timeout(7000)}),
      fetch(new URL("/release.json",site),{signal:AbortSignal.timeout(7000)}),
      fetch(new URL("/",site),{signal:AbortSignal.timeout(7000)}),
    ]);
    if(!siteHealth.ok||!release.ok||!page.ok||!page.headers.get("content-type")?.includes("text/html")||(await siteHealth.json()).release!==api.release||(await release.json()).commit!==api.release)
      throw Error("Vercel et le Worker ne servent pas encore le même commit.");
  }
};
for(let i=0;;i++){
  try{await check();break;}
  catch(error){if(i>=(mode==="monitor"?2:23))throw error;await new Promise(resolve=>setTimeout(resolve,5000));}
}
console.log(sha?"Livraison vérifiée · "+sha:"Versions Vercel et Worker concordantes.");
