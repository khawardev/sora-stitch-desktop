import type {Concept, Idea} from './idea-catalog';
import {normalized, recentHistory} from './creative-history';

// Shared subject/style words cannot tell whether the pose or arrangement changed.
// Catch literal copies here; the semantic reviewer handles paraphrased compositions.
export function repeatsComposition(composition:string,history:Idea[]):boolean{
 const text=normalized(composition);
 return history.some(old=>normalized(old.description)===text);
}

export async function freshComposition(
 history:Idea[],
 generate:(avoid:Idea[],attempt:number)=>Promise<Concept>,
 judge:(candidate:Idea,history:Idea[])=>Promise<boolean>,
):Promise<Concept>{
 const rejected:Idea[]=[];
 for(let attempt=0;attempt<3;attempt++){
  const avoid=[...history,...rejected];
  const result=await generate(avoid,attempt);
  if(!result||typeof result.title!=='string'||!result.title.trim()||typeof result.composition!=='string'||!result.composition.trim()||typeof result.prompt!=='string'||!result.prompt.trim()||!Array.isArray(result.palette)||result.palette.some(color=>typeof color!=='string'))throw new Error('No usable concept returned. Please retry.');
  const candidate={title:result.title,description:result.composition};
  if(!repeatsComposition(result.composition,avoid)&&!await judge(candidate,avoid))return result;
  // Feed back rejected drafts so another attempt actually changes the layout.
  rejected.push(...recentHistory([candidate]));
 }
 throw new Error('Could not create a fresh composition. Try developing another idea.');
}
