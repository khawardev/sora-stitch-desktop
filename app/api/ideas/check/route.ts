import {apiError,readBody} from '@/lib/openai-server';
import {readCreativeHistory} from '@/lib/creative-history';
import {repeatedDesignIndices} from '@/lib/novelty-server';
import { guarded } from "@/lib/api-guard";
export const maxDuration=180;
async function handlePOST(request:Request){
 try{
  const body=await readBody(request),history=readCreativeHistory(body.history);
  if(!Array.isArray(body.candidates)||body.candidates.length<1||body.candidates.length>12)throw new Error('Invalid freshness check.');
  const candidates=body.candidates.map(v=>{if(!v||typeof v.title!=='string'||v.title.length>120||typeof v.description!=='string'||v.description.length>500)throw new Error('Invalid freshness check.');return {title:v.title,description:v.description};});
  return Response.json({repeatedIndices:await repeatedDesignIndices(candidates,history,body.kind==='composition'?'composition':'idea')});
 }catch(e){return apiError(e);}
}
export const POST = guarded(handlePOST);
