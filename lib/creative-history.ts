import type {Idea} from './idea-catalog';
const filler=new Set('a an the with and of in on wearing holding cute little small simple bold clear silhouette centered transparent background cross stitch pattern design illustration full flat colors shapes subject'.split(' '));
export function normalized(text:string):string{return text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function tokens(text:string){return new Set(normalized(text).split(' ').filter(w=>w.length>2&&!filler.has(w)));}
export function repeats(candidate:Idea,history:Idea[]):boolean{
 return history.some(old=>{
  if(normalized(candidate.title)===normalized(old.title)||normalized(candidate.description)===normalized(old.description))return true;
  const a=tokens(`${candidate.title} ${candidate.description}`),b=tokens(`${old.title} ${old.description}`);
  const common=[...a].filter(t=>b.has(t)).length;
  return a.size>=3&&b.size>=3&&common/Math.min(a.size,b.size)>=.85&&common/(a.size+b.size-common)>=.6;
 });
}
export function readCreativeHistory(value:unknown):Idea[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>40)throw new Error('Invalid generation history.');
 return value.map(v=>{if(!v||typeof v.title!=='string'||typeof v.description!=='string'||v.title.length>120||v.description.length>500)throw new Error('Invalid generation history.');return {title:v.title,description:v.description};});
}
export const MAX_PAST_TITLES=300;
// Titles of every idea older than the detailed recent history, so the generator can steer clear of them up front.
export function readPastTitles(value:unknown):string[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>MAX_PAST_TITLES||value.some(v=>typeof v!=='string'||v.length>120))throw new Error('Invalid generation history.');
 return value;
}
export function pastTitles(history:Idea[]):string[]{return history.slice(0,-40).slice(-MAX_PAST_TITLES).map(v=>v.title.slice(0,80));}
export function recentHistory(history:Idea[]):Idea[]{return history.slice(-40).map(v=>({title:v.title.slice(0,120),description:v.description.slice(0,500)}));}
// Each pass asks for a couple of spare ideas, since the freshness checks usually reject some; with a long history or
// a narrow style (costume lineups, one season) that is what lets a batch fill up. If passes run out after at least one
// fresh idea, the fresh ones are returned rather than failing the whole batch.
export const IDEA_PASSES=5,SPARE_IDEAS=2;
export async function uniqueIdeas(count:number,history:Idea[],generate:(missing:number,avoid:Idea[],attempt:number)=>Promise<Idea[]>,judge?:(candidates:Idea[],history:Idea[])=>Promise<number[]>):Promise<Idea[]>{
 const accepted:Idea[]=[],rejected:Idea[]=[];
 for(let attempt=0;attempt<IDEA_PASSES&&accepted.length<count;attempt++){
  const results=await generate(count-accepted.length+SPARE_IDEAS,[...history,...accepted,...rejected],attempt);
  if(!Array.isArray(results))throw new Error('No usable ideas returned. Please retry.');
  const candidates:Idea[]=[];
  for(const idea of results){
   if(!idea||typeof idea.title!=='string'||typeof idea.description!=='string'||!idea.title.trim()||!idea.description.trim()||idea.title.length>120||idea.description.length>500)continue;
   if(!repeats(idea,[...history,...accepted,...candidates]))candidates.push(idea);
   if(candidates.length===count-accepted.length)break;
  }
  const duplicates=judge?await judge(candidates,[...history,...accepted]):[];
  if(duplicates.some(index=>!Number.isInteger(index)||index<0||index>=candidates.length))throw new Error('Invalid freshness result. Please retry.');
  candidates.forEach((idea,index)=>{if(duplicates.includes(index))rejected.push(idea);else accepted.push(idea);});
 }
 if(!accepted.length)throw new Error('Could not find enough fresh ideas. Try another niche or design direction. No repeated ideas were added.');
 return accepted;
}

// Turns per-candidate reviewer verdicts ({label:"C2",repeated:true}) into zero-based candidate indices.
export function repeatedFromVerdicts(verdicts:unknown,count:number):number[]{
 if(!Array.isArray(verdicts))return [];
 const repeated=new Set<number>();
 for(const verdict of verdicts){
  const match=typeof verdict?.label==='string'?/^C(\d+)$/i.exec(verdict.label.trim()):null,index=match?Number(match[1])-1:-1;
  if(verdict?.repeated===true&&index>=0&&index<count)repeated.add(index);
 }
 return [...repeated];
}
