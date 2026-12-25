const resources=new Set(['config.json','generation_config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','added_tokens.json','vocab.json','vocab.txt','merges.txt','tokenizer.model','spiece.model','sentencepiece.bpe.model','chat_template.jinja','preprocessor_config.json','processor_config.json']);
type ModelFile={name:string;size?:number};
export function splitGgufSets<T extends ModelFile>(files:T[]){
 const sets=new Map<string,{total:number;members:Map<number,T>}>();
 for(const file of files){
  const match=/^(.*)-(\d+)-of-(\d+)\.gguf$/i.exec(file.name);
  if(!match)continue;
  const [,prefix,part,totalText]=match;
  const index=Number(part),total=Number(totalText);
  if(!Number.isSafeInteger(index)||index<1||index>total||total<2||total>1000)continue;
  const key=prefix+'\0'+totalText;
  const set=sets.get(key)??{total,members:new Map<number,T>()};
  set.members.set(index,file);
  sets.set(key,set);
 }
 return [...sets.values()].filter(set=>set.members.size===set.total).map(set=>[...set.members].sort(([a],[b])=>a-b).map(([,item])=>item));
}

export function modelGgufVariants<T extends ModelFile>(files:T[]){
 const projectorFiles=files.filter(file=>/\.gguf$/i.test(file.name)&&/(?:^|[/_.-])(?:mmproj|projector)(?:[_.-]|$)/i.test(file.name));
 const ggufWeights=files.filter(file=>/\.gguf$/i.test(file.name)&&!projectorFiles.includes(file));
 const sets=splitGgufSets(ggufWeights);
 const split=sets.map(members=>({
  ...members[0],size:members.every(file=>file.size!==undefined&&Number.isFinite(file.size)&&file.size>0)?members.reduce((total,file)=>total+(file.size??0),0):undefined,shards:members.map(file=>file.name),
 }));
 const gguf=[...ggufWeights.filter(file=>!/-\d+-of-\d+\.gguf$/i.test(file.name)),...split];
 const splitExcluded=ggufWeights.filter(file=>/-\d+-of-\d+\.gguf$/i.test(file.name)).length-sets.reduce((total,files)=>total+files.length,0);
 return {ggufFiles:gguf,projectorFiles,splitExcluded};
}

export async function modelDownloadPlan<T extends ModelFile>(files:T[],readIndex:()=>Promise<any>){
 const names=new Set(files.map(file=>file.name));const support=files.filter(file=>resources.has(file.name)).map(file=>file.name);
 const variants=modelGgufVariants(files);
 let safetensorsFiles:string[]=[];let reason='';
 if(names.has('config.json')){
  if(names.has('model.safetensors.index.json')){const index=await readIndex();const shards=[...new Set(Object.values(index.weight_map??{}))];if(!shards.length||shards.some(name=>typeof name!=='string'||!name.endsWith('.safetensors')||!names.has(name)||name.split(/[\\/]/).includes('..')))throw new Error('The model shard index references missing or unsafe weight files');safetensorsFiles=[...support,'model.safetensors.index.json',...shards as string[]];}
  else if(names.has('model.safetensors'))safetensorsFiles=[...support,'model.safetensors'];
  else if(files.some(file=>file.name.endsWith('.safetensors')))reason='This repository contains alternate weight files without a standard model index. Choose an unambiguous model repository or import the complete local folder from Models.';
 }
 return {safetensorsFiles,...variants,resources:support,reason};
}
