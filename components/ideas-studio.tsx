"use client";
import { Alert } from "@/components/ui/status-alert";
import { Disclosure } from "@/components/ui/disclosure";
import { ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, Close as X, Download, Layers, LinkIcon as Link2, Picture as ImageIcon, Sparkles, Spinner as LoaderCircle, Trash as Trash2 } from "@/components/ui/icons";
import { MultiSelect } from "@/components/ui/multi-select";
import { runPool } from "@/lib/run-pool";
import {ElasticSlider} from "@/components/ui/elastic-slider";
import { Button } from "@/components/ui/button";
import { NativeSelect as Select } from "@/components/ui/native-select";
import { StylePicker } from "@/components/style-picker";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { IDEAS_TABS, tabValues } from "@/lib/navigation";
import { useTabParam } from "@/lib/use-tab-param";
import { Textarea } from "@/components/ui/textarea";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import {DESIGN_DIRECTIONS, isCustomStyleId, type CustomStyle, type CustomStylePrompt, type StyleId} from "@/lib/design-inspiration";
import {customStyleId, loadCustomStyles, saveCustomStyles} from "@/lib/custom-styles";
import {announceDownload, jpegDataUrl, readFile} from "@/lib/image";
import { SURPRISE, YEAR_ROUND, SEASONS, NICHES, DETAIL_LEVELS, designsPerImage, type Idea, type Concept, type IdeaSettings, type PieceFormat } from "@/lib/idea-catalog";
import {repeatsComposition} from "@/lib/composition-generation";
import {pastTitles, recentHistory, repeats} from "@/lib/creative-history";
import { listBrowserArtwork, saveBrowserArtwork, deleteBrowserArtwork, type SavedArtwork } from "@/lib/artwork-browser";
import { imageSettings } from "@/lib/image-model";
import { jsonBody, resultBlob } from "@/lib/api-client";

type Artwork = {url: string; title: string; width: number; colors: number; browserId?: string; mini?: boolean};
type InspirationPlan = {layout: "single" | "collection"; summary: string; matchedStyleId: StyleId | null; newStyle: CustomStylePrompt | null; format: PieceFormat; matching: Idea[]; variations: Idea[]};
type IdeasTab = "generate" | "own" | "inspiration";
// The shared settings a tab applies, shown inside it.
function AppliedSettings({items}:{items:string[]}) {
  return <div className="flex flex-wrap items-center gap-2"><span className="text-base text-muted-foreground">Uses</span>{items.map(item=><Badge key={item}>{item}</Badge>)}</div>;
}
type InspirationNote = {name: string; summary: string; layout: string; styleLabel: string; created: boolean};
type InspirationImage = {id: number; src: string; name: string};
// Images being made, shown as loader cards in the gallery until each one is saved.
type Job = {id: number; title: string; detail: string; step: string};
// Images are drawn a few at a time: enough to finish a batch quickly without hitting the API rate limit.
const IMAGE_CONCURRENCY = 3;
async function request<T>(route: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/${route}`, {method:"POST", headers:{"Content-Type":"application/json"}, body: await jsonBody(body), signal});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Generation failed. Please retry.");
  return data;
}
// A request cut short by Stop: not an error to show.
const stopped = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
export function IdeasStudio() {
  const router = useRouter();
  const mounted=useRef(true);
  const objectUrls = useRef(new Set<string>());
  const stopBatch=useRef(false);
  // Aborts every generation request in flight; Stop swaps in a fresh controller for the next run.
  const abort=useRef(new AbortController());
  useEffect(() => {
    // A fresh controller on every mount: Strict Mode unmounts once in development, which aborts the first one.
    mounted.current=true;abort.current=new AbortController();
    const urls = objectUrls.current;
    return () => { mounted.current=false;stopBatch.current=true;abort.current.abort(); for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  }, []);
  const [settings, setSettings] = useState<IdeaSettings>({theme:SURPRISE, niche:"", count:6, width:100, colors:14, detail:3, inspiration:"mixed"});
  const [ideaHistory,setIdeaHistory]=useState<Idea[]>([]);
  const [conceptHistory,setConceptHistory]=useState<Idea[]>([]);
  const [conceptCustom,setConceptCustom]=useState(false);
  const [customIdea,setCustomIdea]=useState("");
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [selected, setSelected] = useState<Idea | null>(null);
  const [concept, setConcept] = useState<Concept | null>(null);
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [batchProgress,setBatchProgress]=useState("");
  // Several seasons and styles can be chosen; batches spread their designs across them. `settings.theme` and
  // `settings.inspiration` always hold the first of each, for the single-design paths.
  const [seasons,setSeasons]=useState<string[]>([SURPRISE]);
  const [styles,setStyles]=useState<StyleId[]>(["mixed"]);
  const [randomStyles,setRandomStyles]=useState(false);
  const [ownCount,setOwnCount]=useState(1);
  const [jobs,setJobs]=useState<Job[]>([]);
  const jobSeq=useRef(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [restored, setRestored] = useState(false);
  const [customStyles,setCustomStyles]=useState<CustomStyle[]>([]);
  // Read synchronously by generation loops, which run before a new style reaches state.
  const customStylesRef=useRef<CustomStyle[]>([]);
  // Several inspiration images can be queued; each is analysed and generated from in turn.
  const [inspirations,setInspirations]=useState<InspirationImage[]>([]);
  const inspirationSeq=useRef(0);
  const [inspirationUrls,setInspirationUrls]=useState("");
  const [loadingUrl,setLoadingUrl]=useState(false);
  // Same-style patterns: new pieces in exactly the inspiration's format and style, with new subjects.
  // Variations: looser designs inspired by it that follow the shared settings.
  const [matchCount,setMatchCount]=useState(0);
  const [variationCount,setVariationCount]=useState(1);
  const [inspirationNotes,setInspirationNotes]=useState<InspirationNote[]>([]);
  // When on, the chosen seasons retheme the inspiration's new designs.
  const [applySeason,setApplySeason]=useState(true);
  // Bundle: that many matching minis from a collection image, made together and opened as one multi-design listing.
  const [bundleSize,setBundleSize]=useState(0);
  // One bundle per inspiration image, each opened as its own listing.
  const [bundles,setBundles]=useState<{name:string;urls:string[]}[]>([]);
  // Gallery artwork chosen to open together as one multi-design listing, in the order picked.
  const [picked,setPicked]=useState<string[]>([]);
  const [tab]=useTabParam<IdeasTab>(tabValues(IDEAS_TABS));
  useEffect(() => {
    const timer = setTimeout(() => {
    try {
      const styles = loadCustomStyles();
      customStylesRef.current = styles; setCustomStyles(styles);
      const saved = JSON.parse(localStorage.getItem("sorastitch-ideas-v1") || "null");
      if (saved) {
        const style = saved.settings?.inspiration;
        const known=(id:unknown):id is StyleId=>typeof id==="string"&&(isCustomStyleId(id)?styles.some(s=>s.id===id):DESIGN_DIRECTIONS.some(d=>d.id===id));
        const savedStyles=(Array.isArray(saved.styles)?saved.styles:[style]).filter(known);
        const allSeasons=Object.values(SEASONS).flat();
        const savedSeasons=(Array.isArray(saved.seasons)?saved.seasons:[saved.settings?.theme]).filter((t:unknown):t is string=>typeof t==="string"&&allSeasons.includes(t));
        if (savedStyles.length) setStyles(savedStyles);
        if (savedSeasons.length) setSeasons(savedSeasons);
        setRandomStyles(saved.randomStyles===true);
        if (Number.isInteger(saved.ownCount)) setOwnCount(Math.min(8,Math.max(1,saved.ownCount)));
        if (saved.settings) setSettings({...saved.settings,customStyle:undefined,theme:savedSeasons[0]??saved.settings.theme,inspiration:savedStyles[0]??"mixed",detail:saved.settings.detail ?? 1});
        if (Array.isArray(saved.ideas)) setIdeas(saved.ideas);
        setIdeaHistory(Array.isArray(saved.ideaHistory)?saved.ideaHistory:(saved.ideas??[]));
        setConceptHistory(Array.isArray(saved.conceptHistory)?saved.conceptHistory:(saved.concept?[{title:saved.concept.title,description:saved.concept.composition}]:[]));
        if (saved.concept) setConcept(saved.concept);
        setConceptCustom(saved.conceptCustom===true);
        if (saved.selected) setSelected(saved.selected);
        if (Array.isArray(saved.artworks)) setArtworks(saved.artworks.filter((artwork: Artwork) => artwork.url?.startsWith("/api/artwork/")));
        if(saved.discoveryVersion!==3){setSeasons([SURPRISE]);setStyles(["mixed"]);setRandomStyles(false);setSettings(old=>({...old,theme:SURPRISE,inspiration:"mixed",customStyle:undefined,width:100,colors:14,detail:3,perImage:1}));}
      }
    } catch { /* A broken draft should not prevent a new session. */ }
    setRestored(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!restored) return;
    const controller = new AbortController();
    const legacy = fetch("/api/artwork", {signal:controller.signal}).then(response => {
      if (!response.ok) throw new Error("Artwork gallery is unavailable.");
      return response.json();
    }).then(data => Array.isArray(data.artworks) ? data.artworks as Artwork[] : []).catch(() => []);
    void Promise.all([legacy, listBrowserArtwork().catch(() => [])]).then(([oldArtwork, saved]) => {
      if (controller.signal.aborted) return;
      const browserArtwork = saved.map(artwork => {
        const url = URL.createObjectURL(artwork.blob);
        objectUrls.current.add(url);
        return {url, title:artwork.title, width:artwork.width, colors:artwork.colors, browserId:artwork.id, mini:artwork.mini};
      });
      if (browserArtwork.length || oldArtwork.length) setArtworks([...browserArtwork, ...oldArtwork].filter(item=>!JSON.parse(localStorage.getItem("sorastitch-hidden-artwork")||"[]").includes(item.url)));
    });
    return () => controller.abort();
  }, [restored]);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem("sorastitch-ideas-v1", JSON.stringify({discoveryVersion:3, settings, seasons, styles, randomStyles, ownCount, ideas, ideaHistory, conceptHistory, selected, concept, conceptCustom, tab, artworks:artworks.filter(artwork => !artwork.url.startsWith("blob:"))})); }
    catch { /* Generation remains usable if browser storage is unavailable. */ }
  }, [restored, settings, seasons, styles, randomStyles, ownCount, ideas, ideaHistory, conceptHistory, selected, concept, conceptCustom, tab, artworks]);
  // Custom styles travel with each request, since the server only knows the built-in ones.
  function withStyle(s:IdeaSettings,style:StyleId|undefined=s.inspiration):IdeaSettings{
    const custom=isCustomStyleId(style)?customStylesRef.current.find(c=>c.id===style):undefined;
    return {...s,inspiration:custom||!isCustomStyleId(style)?style:"mixed",customStyle:custom?{label:custom.label,guidance:custom.guidance,style:custom.style,rules:custom.rules}:undefined};
  }
  function storeStyles(next:CustomStyle[]){
    customStylesRef.current=next;setCustomStyles(next);
    try{saveCustomStyles(next);}catch{setError("Browser storage is full; this style lasts until you reload.");}
  }
  function deleteStyle(id:StyleId){
    storeStyles(customStylesRef.current.filter(s=>s.id!==id));
    chooseStyles(styles.filter(s=>s!==id));
  }
  function chooseSeasons(next:string[]){
    if(!next.length)return;
    setSeasons(next);setSettings(s=>({...s,theme:next[0]}));
  }
  function chooseStyles(next:StyleId[]){
    const list=next.length?next:["mixed" as StyleId];
    setStyles(list);setSettings(s=>({...s,inspiration:list[0]}));
  }
  const styleName=(id:StyleId)=>[...customStylesRef.current,...DESIGN_DIRECTIONS].find(s=>s.id===id)?.label??"Creative freedom";
  // The season and style for each of `count` designs: seasons in turn, styles in turn (offset per round so every
  // season meets every style), or a random style per design.
  function slots(count:number){
    // Random discovery deliberately stays open instead of sampling a fixed style catalog.
    return Array.from({length:count},(_,i)=>({theme:seasons[i%seasons.length],style:randomStyles?"mixed" as StyleId:styles[(i+Math.floor(i/seasons.length))%styles.length]}));
  }
  async function olderRepeatIndices(candidates:Idea[],history:Idea[],kind:"idea"|"composition"="idea"){
    const older=history.slice(0,-40),found=new Set<number>();
    for(let offset=0;offset<older.length;offset+=20){
      const result=await request<{repeatedIndices:number[]}>("ideas/check",{candidates:recentHistory(candidates),history:recentHistory(older.slice(offset,offset+20)),kind});
      result.repeatedIndices.forEach(index=>found.add(index));
    }
    return found;
  }
  async function checkOlderDesigns(candidates:Idea[],history:Idea[],kind:"idea"|"composition"="idea"){
    if((await olderRepeatIndices(candidates,history,kind)).size)throw new Error("This result repeats an earlier design. It was rejected; generate again for a fresh direction.");
  }
  // One request per season-and-style pair, run side by side; each idea remembers its season and style.
  async function generateIdeas() {
    stopBatch.current=false; setBusy("ideas"); setError("");
    try {
      const groups=new Map<string,{theme:string;style:StyleId;count:number}>();
      for(const slot of slots(settings.count)){
        const key=`${slot.theme}|${slot.style}`,group=groups.get(key);
        if(group)group.count++;else groups.set(key,{...slot,count:1});
      }
      const history=recentHistory(ideaHistory),past=pastTitles(ideaHistory);
      const results=await runPool([...groups.values()].map(group=>async()=>{
        const result=await request<{ideas:Idea[]}>("ideas",{...withStyle({...settings,theme:group.theme,count:group.count},group.style),history,pastTitles:past},abort.current.signal);
        return result.ideas.map(idea=>({...idea,season:group.theme,designFamily:idea.designFamily??group.style}));
      }),4);
      const returned:Idea[]=[];
      for(const result of results)if(result.status==="fulfilled")for(const idea of result.value)if(!repeats(idea,returned))returned.push(idea);
      const failure=results.find(r=>r.status==="rejected") as PromiseRejectedResult|undefined;
      if(!returned.length)throw failure?.reason instanceof Error?failure.reason:new Error("No ideas came back. Please retry.");
      const older=await olderRepeatIndices(returned,ideaHistory);
      const fresh=returned.filter((idea,index)=>!older.has(index)&&!repeats(idea,ideaHistory));
      if(!fresh.length)throw new Error("Every returned idea repeated an earlier design. Generate again for a fresh batch.");
      if(fresh.length<settings.count)setError(`Found ${fresh.length} fresh idea${fresh.length>1?"s":""} of ${settings.count}; the rest would have repeated earlier designs${failure?" or could not be generated":""}. Generate again for more.`);
      setIdeaHistory(old=>[...old,...fresh]);setIdeas(fresh); setSelected(null); setConcept(null); }
    catch (e) { if(!stopped(e))setError(e instanceof Error ? e.message : "Please retry."); }
    finally { setBusy(""); }
  }
  async function makeConcept(idea:Idea,custom:boolean,history:Idea[],snapshot:IdeaSettings){
    const result=await request<Concept>("concepts",{settings:withStyle(snapshot,idea.designFamily??snapshot.inspiration),custom,idea:`${idea.title}: ${idea.description}`,history:recentHistory(history)},abort.current.signal);
    if(repeatsComposition(result.composition,history))throw new Error("A previous composition was returned. Please retry for a fresh concept.");
    await checkOlderDesigns([{title:result.title,description:result.composition}],history,"composition");
    setConceptHistory(old=>[...old,{title:result.title,description:result.composition}]);
    return result;
  }
  async function develop(idea:Idea,custom=false){
    setBusy("concept");setError("");setSelected(idea);setConcept(null);
    try { const result=await makeConcept(idea,custom,conceptHistory,{...settings,theme:idea.season??settings.theme});setConceptCustom(custom);setConcept(result); }
    catch(e){setError(e instanceof Error?e.message:"Please retry.");}finally{setBusy("");}
  }
  async function saveGeneratedImage(blueprint:Concept,custom:boolean,idea:Idea|null,snapshot:IdeaSettings,match?:{format:PieceFormat;reference:string}){
    const response=await fetch("/api/artwork",{method:"POST",headers:{"Content-Type":"application/json"},body:await jsonBody({prompt:blueprint.prompt,layout:blueprint.layout,title:blueprint.title,settings:withStyle(snapshot,blueprint.inspiration??snapshot.inspiration),custom,format:match?.format,reference:match?.reference,image:imageSettings()}),signal:abort.current.signal});
    if(!response.ok){const failure=await response.json().catch(()=>null);throw new Error(failure?.error||"Image generation failed. Please retry.");}
    const id=response.headers.get("X-Artwork-Id"),blob=await resultBlob(response);
    if(blob.type!=="image/png")throw new Error("Unexpected image response. Refresh after redeploying.");
    if(!id)throw new Error("Image response is missing its identifier.");
    const saved:SavedArtwork={id,blob,title:blueprint.title,width:snapshot.width,colors:snapshot.colors,createdAt:new Date().toISOString(),mini:Boolean(match)};
    let storageError:unknown;
    try {await saveBrowserArtwork(saved);}catch(e){storageError=e;}
    if(!mounted.current){if(storageError)throw storageError;return null;}
    const url=URL.createObjectURL(blob);objectUrls.current.add(url);
    const artwork={url,title:saved.title,width:saved.width,colors:saved.colors,browserId:storageError?undefined:id,mini:saved.mini};
    setArtworks(old=>[artwork,...old]);
    if(storageError)throw storageError;
    setIdeas(old=>old.filter(item=>item.title!==idea?.title||item.description!==idea?.description));
    setSelected(null);setConcept(null);
    return artwork;
  }
  const addInspiration=(name:string,src:string)=>setInspirations(old=>[...old,{id:++inspirationSeq.current,name,src}]);
  async function chooseInspirations(files:File[]){
    setError("");
    for(const file of files){
      try{addInspiration(file.name,await readFile(file));}
      catch(e){setError(`${file.name}: ${e instanceof Error?e.message:"This image could not be opened."}`);}
    }
  }
  // Image hosts usually block browser requests, so the server fetches each link and returns a JPEG. Links that fail stay
  // in the box so they can be fixed.
  async function loadInspirationUrls(){
    const list=[...new Set(inspirationUrls.split(/\s+/).map(u=>u.trim()).filter(Boolean))];
    if(!list.length)return;
    setLoadingUrl(true);setError("");
    const failed:string[]=[];
    await runPool(list.map(url=>async()=>{
      try{
        const response=await fetch("/api/image-url",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url})});
        if(!response.ok){const failure=await response.json().catch(()=>null);throw new Error(failure?.error||"The image could not be loaded.");}
        const file=new File([await resultBlob(response)],`${new URL(url).hostname}.jpg`,{type:"image/jpeg"});
        addInspiration(url,await readFile(file));
      }catch{failed.push(url);}
    }),4);
    setInspirationUrls(failed.join("\n"));
    if(failed.length)setError(`${failed.length} link${failed.length>1?"s":""} could not be loaded. Use direct image links.`);
    setLoadingUrl(false);
  }
  // Each inspiration image is handled in turn: one that fails is reported and the next one still runs.
  async function generateFromInspirations(){
    const list=inspirations,matches=bundleSize||matchCount,loose=bundleSize?0:variationCount;
    if(!list.length||matches+loose<1)return;
    stopBatch.current=false;setBusy("inspiration");setError("");setConcept(null);setSelected(null);setInspirationNotes([]);setBundles([]);
    const failures:string[]=[],all:string[]=[];
    try{
      for(const [index,inspiration] of list.entries()){
        if(stopBatch.current)break;
        const prefix=list.length>1?`Image ${index+1} / ${list.length} · `:"";
        const created:string[]=[];
        try{await generateFromInspiration(inspiration,prefix,created,all);}
        catch(e){if(!stopped(e))failures.push(`${list.length>1?`Image ${index+1}: `:""}${e instanceof Error?e.message:"Generation failed."}`);}
        if(bundleSize&&created.length>1)setBundles(old=>[...old,{name:inspiration.name,urls:created}]);
      }
      setBatchProgress(all.length?`${all.length} saved${stopBatch.current?" · stopped early":""}`:"");
      if(failures.length)setError(`${all.length?`${all.length} images saved. `:""}${failures.join(" · ")}`);
    }finally{setBusy("");}
  }
  // Analyse the inspiration, reuse the style it matches or save a new one, then create each same-style pattern and each
  // variation as its own image. Same-style patterns skip the concept step and send the inspiration to the image model
  // as a style reference, at the size and colour count of one inspiration piece. Saved artwork is added to `created` (this
  // image's) and `all` (the whole run, which stays picked for opening as one listing).
  async function generateFromInspiration(inspiration:InspirationImage,prefix:string,created:string[],all:string[]){
    const matches=bundleSize||matchCount,loose=bundleSize?0:variationCount;
    setBatchProgress(`${prefix}Analysing the inspiration image…`);
    let jobIds:number[]=[];
    try{
      const image=await jpegDataUrl(inspiration.src,1280,.85);
      const customStyles=customStylesRef.current.map(({id,label,guidance})=>({id,label,guidance}));
      const plan=await request<InspirationPlan>("inspiration",{image,matching:matches,variations:loose,settings:withStyle(settings),customStyles,seasons:applySeason?seasons:[],bundle:bundleSize>0},abort.current.signal);
      let styleId:StyleId,styleLabel:string;
      if(plan.matchedStyleId){
        styleId=plan.matchedStyleId;
        styleLabel=[...customStylesRef.current,...DESIGN_DIRECTIONS].find(s=>s.id===styleId)?.label??"Matched style";
      }else if(plan.newStyle){
        const style:CustomStyle={...plan.newStyle,id:customStyleId(plan.newStyle.label),thumbnail:await jpegDataUrl(inspiration.src,320,.8),createdAt:new Date().toISOString()};
        storeStyles([style,...customStylesRef.current]);styleId=style.id;styleLabel=style.label;
      }else throw new Error("The inspiration could not be analysed. Try again.");
      const snapshot={...settings,inspiration:styleId};
      setSettings(snapshot);
      setInspirationNotes(old=>[...old,{name:inspiration.name,summary:plan.summary,layout:plan.layout,styleLabel,created:!plan.matchedStyleId}]);
      const total=plan.matching.length+plan.variations.length;
      jobIds=[...plan.matching.map(p=>addJob(p.title,`Same style · ${styleLabel}`)),...plan.variations.map(v=>addJob(v.title,`Variation · ${styleLabel}`))];
      const keep=(artwork:Artwork|null)=>{if(artwork){created.push(artwork.url);all.push(artwork.url);setPicked([...all]);}};
      const reference=await jpegDataUrl(inspiration.src,1024,.85);
      const matchSettings={...snapshot,width:plan.format.stitchWidth,colors:plan.format.colors};
      // Same-style pieces need no concept step, so they are drawn a few at a time.
      setBatchProgress(`${prefix}Creating ${plan.matching.length} in the inspiration's style…`);
      const drawn=await runPool(plan.matching.map((piece,index)=>async()=>{
        try{
          if(stopBatch.current)return;
          updateJob(jobIds[index],"Drawing clean artwork…");
          keep(await saveGeneratedImage({title:piece.title,composition:piece.description,palette:[],prompt:piece.description,inspiration:styleId},true,null,matchSettings,{format:plan.format,reference}));
        }finally{endJob(jobIds[index]);}
      }),IMAGE_CONCURRENCY);
      const failed=drawn.find((r):r is PromiseRejectedResult=>r.status==="rejected");
      if(failed&&!plan.variations.length)throw failed.reason;
      const history=[...conceptHistory];
      for(const [index,idea] of plan.variations.entries()){
        if(stopBatch.current)break;
        const designIdea={...idea,designFamily:styleId},step=plan.matching.length+index+1,theme=applySeason?seasons[index%seasons.length]:snapshot.theme;
        setBatchProgress(`${prefix}${step} / ${total}: creating concept for ${idea.title}…`);
        updateJob(jobIds[step-1],"Writing the concept…");
        const blueprint=await makeConcept(designIdea,true,history,{...snapshot,theme});
        history.push({title:blueprint.title,description:blueprint.composition});
        setBatchProgress(`${prefix}${step} / ${total}: creating transparent PNG…`);
        updateJob(jobIds[step-1],"Drawing clean artwork…");
        keep(await saveGeneratedImage(blueprint,true,designIdea,{...snapshot,theme}));
        endJob(jobIds[step-1]);
      }
    }finally{jobIds.forEach(endJob);}
  }
  // Stops every generation: images not started are skipped and those in progress are cancelled.
  function stopAll(){
    stopBatch.current=true;abort.current.abort();abort.current=new AbortController();
    setJobs([]);setBatchProgress("Stopped.");
  }
  function togglePicked(url:string){setPicked(old=>old.includes(url)?old.filter(u=>u!==url):[...old,url]);}
  function openListing(urls:string[]=picked){
    const chosen=urls.map(url=>artworks.find(a=>a.url===url)).filter((a):a is Artwork=>!!a&&(!a.url.startsWith("blob:")||!!a.browserId));
    if(!chosen.length)return;
    try { sessionStorage.removeItem("sorastitch-pending-artwork");sessionStorage.setItem("sorastitch-pending-listing", JSON.stringify(chosen)); router.push("/studio?tab=bundle"); }
    catch { setError("Browser storage is unavailable. Download the PNGs and upload them in the pattern editor."); }
  }
  async function generateArtwork(){
    if(!concept)return;setBusy("image");setError("");
    try{await saveGeneratedImage(concept,conceptCustom,selected,{...settings,theme:selected?.season??settings.theme});}catch(e){if(!stopped(e))setError(e instanceof Error?e.message:"Please retry.");}finally{setBusy("");}
  }
  function addJob(title:string,detail:string){
    const id=++jobSeq.current;
    setJobs(old=>[...old,{id,title,detail,step:"Queued"}]);
    return id;
  }
  const updateJob=(id:number,step:string)=>setJobs(old=>old.map(job=>job.id===id?{...job,step}:job));
  const endJob=(id:number)=>setJobs(old=>old.filter(job=>job.id!==id));
  // Creates several images at once, a few in parallel, each with its own season and style. It runs in the background:
  // the controls stay usable, a loader card per image shows progress, and Stop cancels the images in progress and skips the rest.
  async function createImages(items:{idea:Idea;custom:boolean;theme:string;style:StyleId}[]){
    if(!items.length)return;
    stopBatch.current=false;setError("");setConcept(null);setSelected(null);
    const ids=items.map(item=>addJob(item.idea.title,`${randomStyles&&!item.idea.designFamily?"Random: ":""}${styleName(item.style)} · ${item.theme}`));
    const history=[...conceptHistory];
    let saved=0;
    const results=await runPool(items.map((item,index)=>async()=>{
      const id=ids[index];
      try{
        if(stopBatch.current)return;
        const snapshot={...settings,theme:item.theme,inspiration:item.style},idea={...item.idea,designFamily:item.style};
        updateJob(id,"Writing the concept…");
        const blueprint=await makeConcept(idea,item.custom,history,snapshot);
        history.push({title:blueprint.title,description:blueprint.composition});
        updateJob(id,"Drawing clean artwork…");
        await saveGeneratedImage(blueprint,item.custom,item.idea,snapshot);
        saved++;
      }finally{endJob(id);}
    }),IMAGE_CONCURRENCY);
    const failures=results.filter((r):r is PromiseRejectedResult=>r.status==="rejected"&&!stopped(r.reason));
    if(stopBatch.current)setBatchProgress(`${saved} of ${items.length} images saved · stopped.`);
    else if(failures.length)setError(`${saved} of ${items.length} images saved. ${failures[0].reason instanceof Error?failures[0].reason.message:"Generation failed."}${items.some(i=>!i.custom)?" Remaining ideas are kept for retry.":""}`);
    else if(items.length>1)setBatchProgress(`${saved} of ${items.length} images saved.`);
  }
  function createFromIdeas(list:Idea[]){
    void createImages(list.map(idea=>({idea,custom:false,theme:idea.season??seasons[0],style:idea.designFamily??styles[0]})));
  }
  function createOwn(){
    const text=customIdea.trim();
    if(!text)return;
    void createImages(slots(ownCount).map(slot=>({idea:{title:text.slice(0,80),description:text},custom:true,...slot})));
    setCustomIdea("");
  }
  async function deleteArtwork(artwork:Artwork){
    try {
      if(artwork.browserId)await deleteBrowserArtwork(artwork.browserId);
      setArtworks(old=>old.filter(item=>item.url!==artwork.url));setPicked(old=>old.filter(u=>u!==artwork.url));
      if(artwork.url.startsWith("blob:")){URL.revokeObjectURL(artwork.url);objectUrls.current.delete(artwork.url);}
      else {const hidden=JSON.parse(localStorage.getItem("sorastitch-hidden-artwork")||"[]");localStorage.setItem("sorastitch-hidden-artwork",JSON.stringify([...hidden,artwork.url]));}
    }catch(e){setError(e instanceof Error?e.message:"Could not delete image.");}
  }
  function openArtwork(artwork: Artwork) {
    try { sessionStorage.setItem("sorastitch-pending-artwork", JSON.stringify(artwork)); router.push("/studio"); }
    catch { setError("Browser storage is unavailable. Download the PNG and upload it in the pattern editor."); }
  }
  const working=!!busy;
  const detail=DETAIL_LEVELS[(settings.detail ?? 1)-1];
  const spinner=<LoaderCircle className="animate-spin" size={16}/>;
  const styleLabel=randomStyles?"Open discovery":styles.length>1?`${styles.length} styles`:[...customStyles,...DESIGN_DIRECTIONS].find(s=>s.id===styles[0])?.label??"Creative freedom (any style)";
  const seasonLabel=seasons.length>1?`${seasons.length} seasons`:seasons[0];
  const creatingTitles=new Set(jobs.map(job=>job.title));
  const perImage=designsPerImage(settings);
  const sizeLabel=`${perImage>1?`${perImage} in a row · `:""}${settings.width} stitches · ${settings.colors} colours`;
  // What each tab takes from the shared settings, so it is clear which controls change which result.
  const inspirationUsesShared=!bundleSize&&variationCount>0;
  const perInspiration=bundleSize||matchCount+variationCount,inspirationTotal=perInspiration*inspirations.length;
  const createLabel=bundleSize?`Create ${inspirations.length>1?`${inspirations.length} bundles`:"bundle"} of ${bundleSize}`:`Create ${inspirationTotal||perInspiration} ${(inspirationTotal||perInspiration)===1?"image":"images"}`;
  const notUsed={
    style: tab==="inspiration" ? "Taken from your image." : "",
    detail: tab==="inspiration"&&!inspirationUsesShared ? "Taken from your image." : "",
    size: tab==="inspiration"&&!inspirationUsesShared ? "Taken from your image." : "",
  };
  const conceptCard=concept && <ToolPanel title="Concept" className="gap-5">
    <div className="[&_h2]:mt-1 [&_h2]:mb-1.5 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-sm [&_p]:text-muted-foreground"><h2>{concept.title}</h2><p>{concept.composition}</p></div>
    <div className="flex flex-wrap gap-1.5 [&_span]:rounded-full [&_span]:bg-muted [&_span]:px-2.5 [&_span]:py-1 [&_span]:text-xs [&_span]:font-medium">{Array.from(new Set(concept.palette)).map(color => <span key={color}>{color}</span>)}</div>
    <Disclosure summary="Edit image prompt"><label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Artwork prompt<textarea rows={6} value={concept.prompt} disabled={working} onChange={e => setConcept({...concept,prompt:e.target.value,layout:undefined})}/></label></Disclosure>
    <div className="flex flex-wrap justify-end gap-2"><Button disabled={working} onClick={generateArtwork}>{busy === "image" && spinner}{busy === "image" ? "Creating artwork… this can take a minute" : "Create artwork"}</Button>{busy === "image" ? <Button variant="outline" onClick={stopAll}><X/>Stop</Button> : <Button variant="ghost" disabled={working} onClick={()=>{setConcept(null);setSelected(null);}}>Cancel</Button>}</div>
  </ToolPanel>;
  return <div className="flex min-h-full flex-col">
    <ToolLayout columns="pageAside">
      <div data-head className="[&_h1]:text-lg [&_h1]:font-semibold [&_h1]:tracking-tight"><h1>Find your next favourite idea</h1><p className="mt-1 max-w-[60ch] text-muted-foreground">A fresh mix of unexpected subjects, styles and little stories.</p></div>
      <ToolWorkspace aria-label="Create artwork">
      <Disclosure variant="frame" summary="Fine-tune your results" meta={<>{styles.length===1&&styles[0]==="mixed"?"Any style":styleLabel} · {settings.width} stitches · {settings.colors} colours</>}><div className="pt-5 [&_fieldset]:grid [&_fieldset]:gap-6 xl:[&_fieldset]:grid-cols-3">
        <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!restored || working}>
          <ToolPanel title="Seasons">
            
            <MultiSelect aria-label="Seasons" groups={Object.entries(SEASONS).map(([label,options])=>({label,options}))} value={seasons} onChange={chooseSeasons} disabled={!restored||working} searchPlaceholder="Search seasons…"/>
          </ToolPanel>
          <ToolPanel title="Style">
            
            <div className={notUsed.style ? "opacity-50" : ""}><StylePicker value={styles} random={randomStyles} onRandomChange={setRandomStyles} disabled={!restored || working} customStyles={customStyles} onDeleteCustom={deleteStyle} onChange={chooseStyles}/></div>
            {notUsed.style && <p className="text-base text-muted-foreground">{notUsed.style}</p>}
            <div className={`flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal ${notUsed.detail ? "opacity-50" : ""}`}>
              <ElasticSlider disabled={working} label="Design detail" min={1} max={5} step={1} value={settings.detail??1} formatValue={v=>DETAIL_LEVELS[v-1].label} onValueChange={detail=>{setSettings({...settings,detail});setIdeas([]);setSelected(null);setConcept(null);}}/>
              <p className="text-sm font-normal text-muted-foreground">{detail.description}</p>
            </div>
            {notUsed.detail && <p className="text-base text-muted-foreground">{notUsed.detail}</p>}
            <div className={`flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal ${notUsed.detail ? "opacity-50" : ""}`}>
              <ElasticSlider disabled={working} label="Designs per image" min={1} max={4} step={1} value={settings.perImage??1} formatValue={v=>v===1?"1 design":`${v} in a row`} onValueChange={perImage=>setSettings({...settings,perImage})}/>
              {(settings.perImage??1)>1 && <p className="text-sm font-normal text-muted-foreground">Width covers the whole row.</p>}
            </div>
          </ToolPanel>
          <ToolPanel title="Pattern size">
            
            <div className={`grid grid-cols-2 gap-2.5 ${notUsed.size ? "opacity-50" : ""}`}>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Width<Select value={settings.width} onChange={e => setSettings({...settings,width:Number(e.target.value)})}>{[32,40,48,56,64,80,100,120,150].map(n => <option value={n} key={n}>{n} stitches</option>)}</Select></label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Colours<Select value={settings.colors} onChange={e => setSettings({...settings,colors:Number(e.target.value)})}>{[2,3,4,5,6,7,8,10,12,16,20,24,30].map(n => <option value={n} key={n}>{n}</option>)}</Select></label>
            </div>
            {notUsed.size && <p className="text-base text-muted-foreground">{notUsed.size}</p>}
          </ToolPanel>
        </fieldset>

      </div></Disclosure>

        {error && <Alert variant="error" onDismiss={() => setError("")}>{error}</Alert>}
        {(batchProgress || busy==="concept") && <div role="status" className="flex items-center gap-2.5 rounded-control bg-muted px-3.5 py-2.5 text-sm font-medium text-primary [&>span]:flex-1">{working && spinner}<span>{busy==="concept" ? `Developing ${selected?.title}…` : batchProgress}</span>{busy==="inspiration" && <Button variant="outline" size="sm" onClick={stopAll}><X/>Stop</Button>}</div>}
        {tab==="generate" && <div className="flex flex-col gap-4">
          <ToolPanel title="Surprise me" className="gap-5">
            <p className="text-muted-foreground">Start with an open mind. Or give the randomness a little direction.</p>
            <div className="grid grid-cols-[minmax(0,1fr)_100px] items-end gap-4 md:grid-cols-2 xl:grid-cols-[minmax(140px,1fr)_minmax(170px,1.4fr)_110px]">
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">Occasion<Select value={seasons.length===1?seasons[0]:"multiple"} disabled={working} onChange={e=>chooseSeasons([e.target.value])}>{seasons.length>1&&<option value="multiple">{seasons.length} selected occasions</option>}{[...new Set([...SEASONS["Seasonal favorites"],...seasons])].map(season=><option key={season} value={season}>{season===SURPRISE?"Anything goes":season===YEAR_ROUND?"Evergreen only":season}</option>)}</Select></label>
              <label className="flex flex-col gap-2 text-base font-medium">
                <span>A little direction <span className="font-normal text-muted-foreground">optional</span></span>
                <Input list="idea-niches" placeholder="A subject, hobby or mood…" maxLength={100} value={settings.niche} disabled={working} onChange={e => setSettings({...settings,niche:e.target.value})}/>
                <datalist id="idea-niches">{NICHES.map(niche => <option key={niche} value={niche}/>)}</datalist>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal">How many?<Select disabled={working} value={settings.count} onChange={e=>setSettings({...settings,count:Number(e.target.value)})}>{Array.from({length:12},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"idea":"ideas"}</option>)}</Select></label>
            </div>
            <div className="flex flex-col items-start gap-3 md:flex-row md:flex-wrap md:items-center md:gap-4 [&>span]:max-w-[45ch] [&>span]:text-xs [&>span]:text-muted-foreground"><Button disabled={!restored || working} onClick={generateIdeas}>{busy === "ideas" ? spinner : <Sparkles/>}{busy === "ideas" ? "Exploring new directions…" : ideas.length ? "Surprise me again" : "Surprise me"}</Button>{busy==="ideas"?<Button variant="outline" onClick={stopAll}>Stop</Button>:<span>{styleLabel} · {seasonLabel===SURPRISE?"Evergreen + seasonal surprises":seasonLabel}</span>}</div>
          </ToolPanel>
          {!conceptCustom && conceptCard}
          {ideas.length > 0 ? <>
            <div className="mt-1 flex items-center justify-between gap-3 [&_h2]:text-base [&_h2]:font-medium"><h2>Suggestions</h2><Button variant="outline" size="sm" disabled={working || ideas.every(idea=>creatingTitles.has(idea.title))} onClick={()=>createFromIdeas(ideas.filter(idea=>!creatingTitles.has(idea.title)))}>Create all {ideas.length} at once</Button></div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">{ideas.map(idea => {
              const family=[...customStyles.map(s=>({id:s.id as StyleId,label:s.label,image:s.thumbnail})),...DESIGN_DIRECTIONS.map(d=>({id:d.id as StyleId,label:d.label,image:`/styles/${d.id}.png`}))].find(direction=>direction.id===idea.designFamily);
              const isSelected=selected === idea || selected?.title === idea.title;
              return <article key={`${idea.title}-${idea.description}`} className={`flex flex-col gap-3 rounded-panel bg-panel p-5 shadow-panel [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:tracking-tight [&_p]:mb-1.5 [&_p]:flex-1 [&_p]:text-sm [&_p]:text-muted-foreground ${isSelected ? "ring-2 ring-primary" : ""}`}>
                <div className="flex min-h-7 items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{idea.season===SURPRISE?"A fresh direction":idea.season}</span>{family && family.id!=="mixed" && <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-primary [&_img]:size-7 [&_img]:shrink-0 [&_img]:rounded-sm [&_img]:bg-muted [&_img]:object-contain"><Image src={family.image} alt="" width={40} height={40} unoptimized/>{family.label}</span>}</div>
                <h3>{idea.title}</h3>
                <p>{idea.description}</p>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,176px),1fr))] gap-2">
                  <Button size="sm" disabled={working || creatingTitles.has(idea.title)} onClick={()=>createFromIdeas([idea])}>{creatingTitles.has(idea.title) && spinner}{creatingTitles.has(idea.title) ? "Creating…" : "Create artwork"}</Button>
                  <Button variant="outline" size="sm" disabled={working} onClick={() => develop(idea)}>{busy==="concept" && isSelected ? spinner : null}Review concept</Button>
                </div>
              </article>;})}
            </div>
          </> : <div className="rounded-panel border border-dashed border-input px-6 py-12 text-center text-muted-foreground [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:mx-auto [&_p]:max-w-sm [&_p]:text-sm [&_svg]:mx-auto [&_svg]:mb-4 [&_svg]:text-primary"><Sparkles size={26} aria-hidden="true"/><h3>Leave room for something unexpected.</h3><p>Discover a graphic floral, an odd little character, a quiet landscape, a clever quote… every batch takes a different path.</p></div>}
        </div>}
        {tab==="own" && <div className="flex flex-col gap-4">
          <ToolPanel title="My own idea" className="gap-5">
            <label htmlFor="custom-idea" className="sr-only">Your idea</label>
            <AppliedSettings items={[seasonLabel,styleLabel,`${detail.label} detail`,sizeLabel]}/>
            <Textarea id="custom-idea" rows={3} maxLength={1200} placeholder="A fox baking Christmas cookies in a tiny apron…" value={customIdea} onChange={e=>setCustomIdea(e.target.value)} disabled={working}/>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-2 text-sm font-medium [&_textarea]:font-normal w-40">Images<Select value={ownCount} disabled={working} onChange={e=>setOwnCount(Number(e.target.value))}>{[1,2,3,4,5,6,7,8].map(n=><option key={n} value={n}>{n} {n===1?"image":"images"}</option>)}</Select></label>
              <Button disabled={working || !customIdea.trim()} onClick={createOwn}><Sparkles/>Create {ownCount} {ownCount===1?"image":"images"}</Button>
            </div>
          </ToolPanel>
          {conceptCustom && conceptCard}
        </div>}
        {tab==="inspiration" && <div className="flex flex-col gap-4">
          <ToolPanel title="From inspiration" className="gap-5">
            <AppliedSettings items={[applySeason?seasonLabel:"Image's own season","Style from image",...(inspirationUsesShared?[`${detail.label} detail · ${sizeLabel}`]:[])]}/>
            <div className="grid gap-5 sm:grid-cols-[200px_minmax(0,1fr)]">
              <div className="flex flex-col gap-3">
                <ImageDropzone id="inspiration-file" label="Upload inspirations" replaceLabel="Add more" disabled={working} onFiles={files=>void chooseInspirations(files)}/>
                {inspirations.length>0 && <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2"><span className="text-base font-medium">{inspirations.length} {inspirations.length===1?"image":"images"}</span><Button size="sm" variant="ghost" disabled={working} onClick={()=>setInspirations([])}>Clear</Button></div>
                  <ul className="grid grid-cols-3 gap-2" aria-label="Inspiration images">
                    {inspirations.map(item=><li key={item.id} className="relative">
                      <Image src={item.src} alt={item.name} title={item.name} width={96} height={96} unoptimized className="aspect-square w-full rounded-lg border border-input bg-background object-contain"/>
                      <button type="button" disabled={working} onClick={()=>setInspirations(old=>old.filter(i=>i.id!==item.id))} aria-label={`Remove ${item.name}`} title="Remove"
                        className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-input bg-background shadow-sm hover:bg-accent disabled:opacity-50"><X size={13}/></button>
                    </li>)}
                  </ul>
                </div>}
              </div>
              <div className="flex flex-col gap-4">
<Disclosure summary="More ways to use this image"><div className="flex flex-col gap-4 pt-5">                <div className="flex flex-col gap-2">
                  <span className="text-base font-medium">Bundle</span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Bundle size">
                    {[0,6,9,12,16].map(n=><button key={n} type="button" role="radio" aria-checked={bundleSize===n} disabled={working} onClick={()=>setBundleSize(n)}
                      className={`h-9 min-w-12 rounded-lg border px-3 text-base font-medium transition-colors disabled:opacity-50 ${bundleSize===n?"border-primary bg-primary text-primary-foreground":"border-input bg-background hover:bg-accent"}`}>{n?n:"Off"}</button>)}
                  </div>
                </div>
                {!bundleSize && <>
                  <ElasticSlider disabled={working} label="Same style" min={0} max={12} step={1} value={matchCount} formatValue={v=>v?String(v):"None"} onValueChange={setMatchCount}/>
                  <ElasticSlider disabled={working} label="Variations" min={0} max={8} step={1} value={variationCount} formatValue={v=>v?String(v):"None"} onValueChange={setVariationCount}/>
                </>}
                <label className="flex cursor-pointer items-center gap-2 text-base"><Checkbox checked={applySeason} disabled={working} onCheckedChange={v => setApplySeason(v === true)}/>Theme for {seasonLabel}</label>
</div></Disclosure>                <div className="flex flex-wrap gap-2">
                  <Button disabled={working || !inspirations.length || perInspiration < 1} onClick={generateFromInspirations}>{busy==="inspiration" ? spinner : <Sparkles/>}{createLabel}</Button>
                  {bundles.map((bundle,index)=><Button key={index} variant="outline" disabled={working} title={bundle.name} onClick={()=>openListing(bundle.urls)}><Layers/>Open bundle{bundles.length>1?` ${index+1}`:""} ({bundle.urls.length})</Button>)}
                </div>
                {inspirations.length>1 && perInspiration>0 && <p className="text-sm font-normal text-muted-foreground">{perInspiration} per image · each image is analysed in turn</p>}
              </div>
            </div>
<Disclosure variant="inline" summary="Use image links instead"><div className="flex flex-col gap-4 pt-5">            <form className="flex flex-col gap-2 sm:flex-row sm:items-start" onSubmit={e=>{e.preventDefault();void loadInspirationUrls();}}>
              <label htmlFor="inspiration-url" className="sr-only">Image links</label>
              <Textarea id="inspiration-url" rows={2} placeholder="Or paste image links, one per line" value={inspirationUrls} disabled={working||loadingUrl} onChange={e=>setInspirationUrls(e.target.value)}/>
              <Button type="submit" variant="outline" disabled={working||loadingUrl||!inspirationUrls.trim()}>{loadingUrl ? spinner : <Link2/>}Load links</Button>
            </form></div></Disclosure>
            {inspirationNotes.map((note,index)=><p key={index} className="rounded-lg bg-accent p-3 text-base text-accent-foreground" title={note.summary}>{inspirationNotes.length>1 && <span className="text-muted-foreground">Image {index+1} · </span>}<span className="font-medium">{note.created ? "New style" : "Style"}: {note.styleLabel}</span> · {note.layout === "collection" ? "Mini collection" : "Single design"}</p>)}
          </ToolPanel>
        </div>}
      </ToolWorkspace>
      <ToolSidebar aria-label="Your artwork">
        <ToolPanel title="Your artwork" meta={artworks.length > 0 ? `${artworks.length}` : null}>
        {jobs.length > 0 && <section className="mb-3.5 flex flex-col gap-2.5 rounded-panel bg-muted p-3" role="status" aria-live="polite">
          <div className="flex items-center gap-2 text-sm text-primary [&>span]:min-w-0 [&>span]:flex-1">
            {spinner}
            <span><strong>Generating {jobs.length} {jobs.length===1?"image":"images"}</strong>{jobs.some(job=>job.step==="Queued") ? ` · ${jobs.filter(job=>job.step!=="Queued").length} in progress, ${jobs.filter(job=>job.step==="Queued").length} queued` : ""}</span>
            <Button variant="outline" size="sm" onClick={stopAll}><X/>Stop</Button>
          </div>
          <div className="flex flex-col gap-2">{jobs.map(job=><div key={job.id} className="flex items-center gap-2.5 rounded-control border bg-card p-2 [&_h3]:truncate [&_h3]:text-sm [&_h3]:font-semibold [&_p]:truncate [&_p]:text-xs [&_p]:text-muted-foreground">
            <div className="size-13 shrink-0 animate-pulse rounded-control bg-muted-foreground/15" aria-hidden="true"/>
            <div className="min-w-0"><h3 title={job.title}>{job.title}</h3><p>{job.detail}</p><p className="font-medium text-primary!">{job.step}</p></div>
          </div>)}</div>
        </section>}
        {artworks.length > 0 && <div className="mb-3 flex flex-col gap-2">
          <p className="text-base text-muted-foreground">{picked.length ? `${picked.length} selected` : "Select to combine into one listing"}</p>
          {picked.length > 0 && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={working} onClick={()=>openListing()}><Layers/>Open {picked.length} as one listing</Button><Button size="sm" variant="ghost" disabled={working} onClick={()=>setPicked([])}>Clear</Button></div>}
        </div>}
        {artworks.length === 0 ? <div className="py-4 text-muted-foreground [&_svg]:mb-5 [&_svg]:text-primary [&_p]:mb-2 [&_p]:font-medium [&_p]:text-foreground [&_span]:text-sm"><ImageIcon size={24} aria-hidden="true"/><p>Your next design starts with a spark.</p><span>Pick an idea, then create its artwork. Your saved images will appear here.</span></div> :
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 lg:flex lg:flex-col">{artworks.map(artwork => <article className="flex flex-col gap-2.5 rounded-control border p-3" key={artwork.url}>
          <div className="aspect-square w-full overflow-hidden rounded-control bg-checker [&_img]:size-full [&_img]:object-contain relative"><Image src={artwork.url} alt={artwork.title} width={1024} height={1024} unoptimized/>
            <label className="absolute left-2 top-2 inline-flex h-8 cursor-pointer items-center gap-2 rounded-md bg-background px-2 text-base font-medium text-primary shadow-sm" title="Select for a multi-design listing"><Checkbox checked={picked.includes(artwork.url)} disabled={working || (artwork.url.startsWith("blob:") && !artwork.browserId)} onChange={()=>togglePicked(artwork.url)} aria-label={`Select ${artwork.title} for the listing`}/>{picked.includes(artwork.url) ? picked.indexOf(artwork.url)+1 : null}</label>
          </div>
          <div className="[&_h3]:truncate [&_h3]:text-[15px] [&_h3]:font-semibold [&_p]:mt-0.5 [&_p]:text-sm [&_p]:text-muted-foreground"><h3 title={artwork.title}>{artwork.title}</h3><p>{artwork.mini ? "Same style · " : ""}{artwork.width} stitches · {artwork.colors} colours</p></div>
          <Button fullWidth disabled={working || (artwork.url.startsWith("blob:") && !artwork.browserId)} onClick={() => openArtwork(artwork)}>Open in editor <ArrowRight size={15}/></Button>
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="sm" fullWidth><a href={artwork.url} download={`${artwork.title.replace(/[^a-z0-9]/gi,"-")}.png`} onClick={e=>announceDownload(e.currentTarget.download)}><Download size={15}/> PNG</a></Button>
            <Button variant="outline" size="sm" fullWidth disabled={working} onClick={()=>deleteArtwork(artwork)} aria-label={`Delete ${artwork.title}`}><Trash2 size={15}/> Delete</Button>
          </div>
        </article>)}</div>}
        </ToolPanel>
      </ToolSidebar>
    </ToolLayout>
  </div>;
}
