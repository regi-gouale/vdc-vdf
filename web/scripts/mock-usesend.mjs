import {appendFileSync} from "node:fs";

const fetchOriginal=globalThis.fetch;
globalThis.fetch=async (input,options)=>{
  if(String(input)!=="https://app.usesend.com/api/v1/emails")return fetchOriginal(input,options);
  const payload=JSON.parse(options.body);
  appendFileSync(process.env.VDC_TEST_MAIL_LOG,JSON.stringify({...payload,key:options.headers["Idempotency-Key"]})+"\n");
  return Response.json({emailId:"mock-useSend"});
};
