import {lstat,realpath,rmdir,unlink} from 'node:fs/promises';
import {isAbsolute,join,relative,sep} from 'node:path';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

const uuid=z.uuid();
function within(directory:string,path:string){
 const name=relative(directory,path);
 return !isAbsolute(name)&&name!=='..'&&!name.startsWith('..'+sep);
}
const missing=(error:unknown)=>(error as NodeJS.ErrnoException).code==='ENOENT';

export function registerManagedModelStorage(app:FastifyInstance,context:AppContext){
 const store=context.store;
 const parent=join(context.dataDirectory,'models','downloads');
 const cleaning=new Set<string>();
 const directoryFor=(job:any)=>join(parent,uuid.parse(job.id));
 const verifiedDirectory=async(job:any)=>{
  const dir=directoryFor(job);
  if(relative(dir,job.directory??'')!=='')throw new Error('The download directory does not match its managed identity.');
  const visible=await lstat(dir).catch(error=>{if(missing(error))return null;throw error;});
  if(!visible)return null;
  if(visible.isSymbolicLink()||!visible.isDirectory())throw new Error('Managed model storage was moved or linked.');
  const [root,actual]=await Promise.all([realpath(parent),realpath(dir)]);
  if(relative(root,actual)!==job.id)throw new Error('Managed model storage was moved or linked.');
  return actual;
 };
 const listFiles=async(job:any)=>{
  const dir=await verifiedDirectory(job);
  if(!dir)return [];
  const files=[];
  for(const name of new Set<string>(job.files??[])){
   if(typeof name!=='string'||name.includes('\\')||!name.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!part.includes(':')))throw new Error('Unsafe path in managed download records.');
   let folder=dir,valid=true;
   const parts=name.split('/');
   for(const segment of parts.slice(0,-1)){
    folder=join(folder,segment);
    const info=await lstat(folder).catch(error=>{if(missing(error))return null;throw error;});
    if(!info){valid=false;break;}
    if(info.isSymbolicLink()||!info.isDirectory()||!within(dir,await realpath(folder)))throw new Error('Managed model data includes a linked folder.');
   }
   if(!valid)continue;
   for(const suffix of ['','.horizon-part']){
    const path=join(folder,parts.at(-1)!+suffix);
    const info=await lstat(path).catch(error=>{if(missing(error))return null;throw error;});
    if(!info)continue;
    if(info.isSymbolicLink()||!info.isFile()||!within(dir,await realpath(path)))throw new Error('Managed model data includes an unsafe file.');
    files.push({path,bytes:info.size});
   }
  }
  return files;
 };
 app.get('/api/model-storage',async()=>{
  const models=new Map(store.list('local_models').map(item=>[item.id,item]));
  return {downloads:await Promise.all(store.list('model_downloads').filter(job=>job.status==='completed').map(async job=>{
   const entry=models.get(job.model?.id);
   const base={id:job.id,modelId:entry?.id,name:entry?.name??job.repo};
   try{return {...base,bytes:(await listFiles(job)).reduce((sum,file)=>sum+file.bytes,0)};}
   catch(error){return {...base,error:(error as Error).message};}
  }))};
 });
 app.delete<{Params:{id:string}}>('/api/model-storage/:id',async(request,reply)=>{
  z.object({confirm:z.literal(true)}).strict().parse(request.body);
  const job=store.get('model_downloads',uuid.parse(request.params.id));
  if(job?.status!=='completed')return reply.code(404).send({error:'Managed download not found'});
  if(cleaning.has(job.id))return reply.code(409).send({error:'This download is already being cleaned up'});
  cleaning.add(job.id);
  try{
   const runtime=context.ephemeral.get('modelRuntime');
   const idle=()=>!runtime?.balance?.active&&!runtime?.balance?.queued&&!runtime?.balance?.activating&&(!job.model?.id||runtime?.loaded?.modelId!==job.model.id);
   if(!idle())throw new Error('Unload this model and finish active inference before removing its files.');
   const dir=await verifiedDirectory(job);
   const files=await listFiles(job);
   const paths=new Set(files.map(file=>file.path));
   const users=store.list('local_models');
   for(const entry of users){
    if(entry.id===job.model?.id)continue;
    for(const path of [entry.path,entry.configuration?.visionProjectorPath,...(entry.configuration?.loraAdapters??[]).map((adapter:any)=>adapter.path)]){
     if(typeof path!=='string'||!path||!dir)continue;
     const actual=await realpath(path).catch(()=>path);
     if(within(dir,actual))throw new Error('Another library entry still uses files from this download.');
    }
   }
   if(!idle())throw new Error('The model became active before cleanup could start.');
   const entry=job.model?.id&&store.get('local_models',job.model.id);
   const actualEntry=entry&&dir?await realpath(entry.path).catch(()=>entry.path):undefined;
   if(!idle())throw new Error('The model became active before cleanup could start.');
   if(entry&&dir&&actualEntry&&within(dir,actualEntry))store.delete('local_models',entry.id);
   let removed=0;
   for(const path of paths){
    try{await unlink(path);removed++;}catch(error){if(!missing(error))throw error;}
   }
   if(dir)await rmdir(dir).catch(error=>{if(!missing(error)&&!['ENOTEMPTY','EEXIST'].includes((error as NodeJS.ErrnoException).code??''))throw error;});
   store.delete('model_downloads',job.id);
   return {removed};
  }finally{cleaning.delete(job.id);}
 });
}
