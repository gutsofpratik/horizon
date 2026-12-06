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
const cache=new Map<string,{expires:number;value:any}>();
export async function discoverModelCatalog(query:string,format:string,kind='chat',cursor=''){
 const hardware=await modelHardware(),key=[query,format,kind,cursor,Math.floor(hardware.weightBudgetGiB)].join('|'),previous=cache.get(key);if(previous&&previous.expires>Date.now())return previous.value;
 if(format==='mlx'&&!(hardware.platform==='darwin'&&hardware.arch==='arm64'))return {models:[],reason:'MLX models require an Apple Silicon Mac.'};
 const url=new URL('https://huggingface.co/api/models');url.searchParams.set('pipeline_tag',kind==='voice'?'automatic-speech-recognition':'text-generation');url.searchParams.set('filter',kind==='voice'?'transformers':format==='mlx'?'mlx':'gguf');url.searchParams.set('limit',kind==='voice'?'18':'60');url.searchParams.set('sort','downloads');url.searchParams.set('direction','-1');if(query)url.searchParams.set('search',query);if(cursor)url.searchParams.set('cursor',cursor);
 const response=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Model catalog returned '+response.status);const data=await response.json();let nextCursor:string|null=null;const next=response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/);if(next){const page=new URL(next[1]);if(page.origin==='https://huggingface.co'&&page.pathname==='/api/models')nextCursor=page.searchParams.get('cursor');}let models:any[];
 if(kind==='voice'){
  const candidates=data.filter((model:any)=>/^[\w.-]+\/[\w.-]+$/.test(model.id)&&[...(model.tags??[]),model.config?.model_type].some(type=>speechArchitectures.has(type))).slice(0,10);
  models=(await Promise.all(candidates.map(async(model:any)=>{try{const detailResponse=await fetch('https://huggingface.co/api/models/'+model.id+'?blobs=true',{signal:AbortSignal.timeout(12000)});if(!detailResponse.ok)return null;const detail=await detailResponse.json();if(!/^[a-f0-9]{40}$/.test(detail.sha))return null;const configResponse=await fetch('https://huggingface.co/'+model.id+'/resolve/'+detail.sha+'/config.json',{signal:AbortSignal.timeout(12000)});if(!configResponse.ok)return null;const config=await configResponse.json();if(!speechArchitectures.has(config.model_type)||config.auto_map)return null;const weights=(detail.siblings??[]).filter((file:any)=>/^(?:model(?:-\d+-of-\d+)?)\.safetensors$/.test(file.rfilename));const bytes=weights.reduce((sum:number,file:any)=>sum+Number(file.size??file.lfs?.size??0),0);if(!weights.length||bytes<=0||bytes*2.5>hardware.availableRamGiB*1024**3*.7)return null;return {id:model.id,name:model.id.split('/')[1],publisher:model.id.split('/')[0],downloads:model.downloads??0,likes:model.likes??0,task:'speech',architecture:config.model_type,estimatedWeightGiB:bytes/1024**3,url:'https://huggingface.co/'+model.id};}catch{return null;}}))).filter(Boolean);
 }else models=data.map((model:any)=>{const params=modelParameterBillions(model.id);return {id:model.id,name:model.id.split('/').slice(1).join('/'),publisher:model.id.split('/')[0],basePublisher:baseModelPublisher(model.tags),downloads:model.downloads??0,likes:model.likes??0,parameterBillions:params,estimatedWeightGiB:params===null?null:params*.65,compatibility:'estimated-memory-fit',url:'https://huggingface.co/'+model.id};}).filter((model:any)=>model.estimatedWeightGiB!==null&&model.estimatedWeightGiB<=hardware.weightBudgetGiB);
 const value={models,hardware,nextCursor,reason:models.length?null:kind==='voice'?'No supported speech models fit the currently available memory. Try Whisper or a smaller model.':'No matching model fits the current memory estimate. Try a smaller model.'};if(cache.size>=20)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+60000});return value;
}
