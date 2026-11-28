export const dynamic="force-static";
export function GET(){
  return Response.json({commit:process.env.VDC_RELEASE_SHA||process.env.VERCEL_GIT_COMMIT_SHA||"local"});
}
