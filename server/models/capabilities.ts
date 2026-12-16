import {open,stat,readFile,type FileHandle} from 'node:fs/promises';import {join,dirname} from 'node:path';
import {extractTemplateEffortLevels,type EffortLevel} from '../providers/effort-levels.ts';
type Capabilities={capabilities:string[];capabilitiesKnown:boolean;reasoningMode?:string;effortLevels?:EffortLevel[]};
const cache=new Map<string,{signature:string;value:Promise<Capabilities>}>();
class MetadataReader{
 position=0;private start=-1;private buffer=Buffer.alloc(0);constructor(private file:FileHandle,private size:number){}
 skip(n:number){if(!Number.isSafeInteger(n)||n<0||this.position+n>Math.min(this.size,64*1024*1024))throw Error('Invalid or oversized GGUF metadata');this.position+=n;}
 async read(n:number){if(n>2*1024*1024)throw Error('Metadata string is too large');const out=Buffer.alloc(n);let filled=0;while(filled<n){this.skip(0);if(this.position<this.start||this.position>=this.start+this.buffer.length){this.start=this.position;const buffer=Buffer.alloc(Math.min(65536,this.size-this.position));const {bytesRead}=await this.file.read(buffer,0,buffer.length,this.position);if(!bytesRead)throw Error('Truncated GGUF metadata');this.buffer=buffer.subarray(0,bytesRead);}const count=Math.min(n-filled,this.start+this.buffer.length-this.position);this.buffer.copy(out,filled,this.position-this.start,this.position-this.start+count);this.skip(count);filled+=count;}return out;}
 async u32(){return (await this.read(4)).readUInt32LE();}async u64(){const n=Number((await this.read(8)).readBigUInt64LE());if(!Number.isSafeInteger(n))throw Error('Oversized metadata value');return n;}
 async string(){return (await this.read(await this.u64())).toString('utf8');}
 async value(type:number,depth=0):Promise<void>{if(depth>3)throw Error('Nested metadata limit');const size=({0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8} as Record<number,number>)[type];if(size){this.skip(size);return;}if(type===8){this.skip(await this.u64());return;}if(type===9){const subtype=await this.u32(),count=await this.u64();if(count>1000000)throw Error('Array metadata limit');for(let i=0;i<count;i++)await this.value(subtype,depth+1);return;}throw Error('Unsupported metadata type');}
}
async function readGgufString(file:FileHandle,size:number,field:string):Promise<string>{
 const reader=new MetadataReader(file,size);
 if((await reader.read(4)).toString()!=='GGUF'||![2,3].includes(await reader.u32()))throw Error('Unsupported GGUF');
 await reader.u64();
 const count=await reader.u64();
 if(count>10000)throw Error('Metadata count limit');
 for(let i=0;i<count;i++){
  const key=await reader.string(),type=await reader.u32();
  if(key===field&&type===8)return reader.string();
  await reader.value(type);
 }
 return '';
}
export async function readGgufArchitecture(path:string):Promise<string>{
 const file=await open(path,'r');
 try{return await readGgufString(file,(await file.stat()).size,'general.architecture');}
 finally{await file.close();}
}
export async function inspectModelCapabilities(entry:any):Promise<Capabilities>{
 let info;try{info=await stat(entry.path);}catch{return {capabilities:[],capabilitiesKnown:false};}
 const signature=entry.path+':'+info.size+':'+info.mtimeMs;const previous=cache.get(entry.path);if(previous?.signature===signature)return previous.value;
 const value=(async()=>{try{let template='';if(entry.path.toLowerCase().endsWith('.gguf')){const file=await open(entry.path,'r');try{template=await readGgufString(file,info.size,'tokenizer.chat_template');}finally{await file.close();}}else{const config=join(info.isDirectory()?entry.path:dirname(entry.path),'tokenizer_config.json');if((await stat(config)).size>8*1024*1024)throw Error('Tokenizer metadata limit');const json=JSON.parse(await readFile(config,'utf8'));template=typeof json.chat_template==='string'?json.chat_template:json.chat_template?.find((item:any)=>item.name==='default')?.template??'';}
 const thinking=/enable_thinking|<think>|reasoning_effort/.test(template);const effortLevels=thinking?extractTemplateEffortLevels(template):undefined;return {capabilities:[...(template.includes('tools')?['tools']:[]),...(thinking?['thinking']:[])],capabilitiesKnown:!!template,...(thinking?{reasoningMode:'native'}:{}),...(effortLevels?{effortLevels}:{})};}catch{return {capabilities:[],capabilitiesKnown:false};}})();
 if(cache.size>=100)cache.delete(cache.keys().next().value!);cache.set(entry.path,{signature,value});return value;
}
