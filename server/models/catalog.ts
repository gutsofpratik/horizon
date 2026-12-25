import {modelGgufVariants} from './download-plan.ts';
import {modelHardware,modelParameterBillions} from './hardware.ts';
import {speechArchitectures} from './speech.ts';
function baseModelPublisher(tags:unknown){
 if(!Array.isArray(tags))return undefined;
 for(const tag of tags){
  if(typeof tag!=='string')continue;
  const base=tag.match(/^base_model:(?:(?:quantized|finetune|adapter|merge):)?([a-z0-9][a-z0-9._-]{0,79})\/[a-z0-9._-]+$/i);
  if(base)return base[1];
 }
}
function positiveNumber(value:unknown){
 const number=Number(value);
 return Number.isFinite(number)&&number>0?number:null;
}
const cache=new Map<string,{expires:number;value:any}>();
async function fetchCatalogPage(query:string,kind:string,filter:string,cursor:string){
 const url=new URL('https://huggingface.co/api/models');
 url.searchParams.set('pipeline_tag',kind==='voice'?'automatic-speech-recognition':'text-generation');
 url.searchParams.set('filter',filter);
 url.searchParams.set('limit',kind==='voice'?'18':'60');
 url.searchParams.set('sort','downloads');
 if(kind==='chat'){
  for(const field of ['tags','downloads','likes','gguf','safetensors','siblings'])url.searchParams.append('expand',field);
 }
 url.searchParams.set('direction','-1');
 if(query)url.searchParams.set('search',query);
 if(cursor)url.searchParams.set('cursor',cursor);
 const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('Model catalog returned '+response.status);
 const next=response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/);
 const nextUrl=next?new URL(next[1]):undefined;
 const nextCursor=nextUrl?.origin==='https://huggingface.co'&&nextUrl.pathname==='/api/models'?nextUrl.searchParams.get('cursor'):null;
 return {filter,data:await response.json() as any[],nextCursor};
}
export async function discoverModelCatalog(query:string,format:string,kind='chat',cursor=''){
 const hardware=await modelHardware(),key=[query,format,kind,cursor,Math.floor(hardware.weightBudgetGiB)].join('|'),previous=cache.get(key);if(previous&&previous.expires>Date.now())return previous.value;
 if(format==='mlx'&&!(hardware.platform==='darwin'&&hardware.arch==='arm64'))return {models:[],reason:'MLX models require an Apple Silicon Mac.'};
 const mlxSupported=hardware.platform==='darwin'&&hardware.arch==='arm64';
 const mixed=kind==='chat'&&format==='all';
 const filters=mixed?['gguf','safetensors',...(mlxSupported?['mlx']:[])]:[kind==='voice'?'transformers':['mlx','safetensors'].includes(format)?format:'gguf'];
 let positions:Record<string,string>={};
 if(mixed&&cursor){
  try{positions=JSON.parse(cursor);}catch{throw new Error('The model catalog cursor is invalid');}
  if(typeof positions!=='object'||!positions||Array.isArray(positions))throw new Error('The model catalog cursor is invalid');
 }
 const pages=await Promise.all(filters.filter(filter=>!mixed||!cursor||typeof positions[filter]==='string').map(filter=>fetchCatalogPage(query,kind,filter,mixed?positions[filter]??'':cursor)));
 const dataById=new Map<string,any>();
 for(const page of pages)for(const model of page.data){
  if(typeof model.id!=='string')continue;
  const isMlx=(model.tags??[]).includes('mlx')||model.library_name==='mlx';
  if(kind==='chat'&&page.filter==='safetensors'&&isMlx)continue;
  const previous=dataById.get(model.id);
  dataById.set(model.id,{...model,formats:[...new Set([...(previous?.formats??[]),page.filter])]});
 }
 const data=[...dataById.values()].sort((a,b)=>(b.downloads??0)-(a.downloads??0));
 const positionsNext=Object.fromEntries(pages.filter(page=>!!page.nextCursor).map(page=>[page.filter,page.nextCursor]));
 const nextCursor=mixed?(Object.keys(positionsNext).length?JSON.stringify(positionsNext):null):pages[0]?.nextCursor??null;
 let models:any[];
 if(kind==='voice'){
  const candidates=data.filter((model:any)=>/^[\w.-]+\/[\w.-]+$/.test(model.id)&&[...(model.tags??[]),model.config?.model_type].some(type=>speechArchitectures.has(type))).slice(0,10);
  models=(await Promise.all(candidates.map(async(model:any)=>{try{const detailResponse=await fetch('https://huggingface.co/api/models/'+model.id+'?blobs=true',{signal:AbortSignal.timeout(12000)});if(!detailResponse.ok)return null;const detail=await detailResponse.json();if(!/^[a-f0-9]{40}$/.test(detail.sha))return null;const configResponse=await fetch('https://huggingface.co/'+model.id+'/resolve/'+detail.sha+'/config.json',{signal:AbortSignal.timeout(12000)});if(!configResponse.ok)return null;const config=await configResponse.json();if(!speechArchitectures.has(config.model_type)||config.auto_map)return null;const weights=(detail.siblings??[]).filter((file:any)=>/^(?:model(?:-\d+-of-\d+)?)\.safetensors$/.test(file.rfilename));const bytes=weights.reduce((sum:number,file:any)=>sum+Number(file.size??file.lfs?.size??0),0);if(!weights.length||bytes<=0||bytes*2.5>hardware.availableRamGiB*1024**3*.7)return null;return {id:model.id,name:model.id.split('/')[1],publisher:model.id.split('/')[0],downloads:model.downloads??0,likes:model.likes??0,task:'speech',architecture:config.model_type,estimatedWeightGiB:bytes/1024**3,url:'https://huggingface.co/'+model.id};}catch{return null;}}))).filter(Boolean);
 }else models=data.map((model:any)=>{
  const gguf=model.formats.includes('gguf'),mlx=model.formats.includes('mlx');
  const metadata=gguf?model.gguf:model.safetensors;
  const published=positiveNumber(metadata?.total);
  const params=published===null?modelParameterBillions(model.id):published/1e9;
  const siblings=(model.siblings??[]).flatMap((file:any)=>typeof file.rfilename==='string'?[{
   name:file.rfilename,size:positiveNumber(file.size??file.lfs?.size)??undefined,
  }]:[]) as {name:string;size?:number}[];
  const variants=gguf?modelGgufVariants(siblings).ggufFiles:[];
  const sizes=variants.flatMap(variant=>variant.size===undefined?[]:[variant.size]);
  const tensors=siblings.filter(file=>/^model(?:-\d+-of-\d+)?\.safetensors$/i.test(file.name));
  const tensorBytes=tensors.length&&tensors.every(file=>file.size!==undefined)
   ?tensors.reduce((sum,file)=>sum+file.size!,0):null;
  const fileBytes=gguf?(sizes.length?Math.min(...sizes):null):tensorBytes;
  const splitGguf=gguf&&siblings.some(file=>/-\d+-of-\d+\.gguf$/i.test(file.name));
  const publishedBytes=splitGguf?null:positiveNumber(metadata?.totalFileSize);
  const bytes=fileBytes??publishedBytes;
  const estimate=bytes!==null?bytes/1024**3:params===null?null:params*(gguf||mlx?0.65:2);
  return {id:model.id,name:model.id.split('/').slice(1).join('/'),publisher:model.id.split('/')[0],basePublisher:baseModelPublisher(model.tags),downloads:model.downloads??0,likes:model.likes??0,parameterBillions:params,formats:model.formats,
   estimatedWeightGiB:estimate,compatibility:estimate===null?'unknown':estimate<=hardware.weightBudgetGiB?'estimated-memory-fit':'exceeds-budget',weightEstimateSource:fileBytes!==null?'publisher-files':publishedBytes!==null||published!==null?'publisher-metadata':params===null?'unknown':'repository-name',url:'https://huggingface.co/'+model.id};
 }).filter((model:any)=>query||model.compatibility!=='exceeds-budget');
 const value={models,hardware,nextCursor,reason:models.length?null:kind==='voice'?'No supported speech models fit the currently available memory. Try Whisper or a smaller model.':'No matching model fits the current memory estimate. Try a smaller model.'};if(cache.size>=20)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+60000});return value;
}
