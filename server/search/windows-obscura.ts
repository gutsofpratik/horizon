import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {isIP} from 'node:net';
import {dirname,join} from 'node:path';
import {createInterface} from 'node:readline';
import JSZip from 'jszip';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {BrowserEgress} from '../browser/egress.ts';
import {installationVerified,rememberInstallation} from '../runtime/installation-stamp.ts';
import {registerOwnedProcess} from '../runtime/managed-process.ts';
import {ToolError} from '../tools/registry.ts';
import type {PageRenderer} from './fetch.ts';
import {publicAddress} from './provider.ts';

const version='v0.2.8';
const asset='obscura-x86_64-windows.zip';
const archiveSize=72_738_380;
const archiveHash='467bce9ce8b3c8dbc5759b0da3aa22737b6d2ceba50c819bb602093768a54417';
const workerName='obscura-worker.exe';
const workerReply=z.object({ok:z.boolean(),result:z.unknown()});
const navigation=z.object({url:z.string().url(),status:z.number().int(),title:z.string()});
const extracted=z.object({url:z.string().url(),text:z.string()});
const packFile=(name:string)=>name===workerName||/^[a-z\d_][a-z\d_.-]*\.dll$/i.test(name);

async function verifiedWorker(directory:string){
 const names=(await readdir(directory)).filter(packFile).sort();
 if(!names.includes(workerName))return undefined;
 const files=names.map(name=>join(directory,name));
 if(await installationVerified(join(directory,'verified.json'),archiveHash,files))return join(directory,workerName);
}

async function installWorker(root:string,signal:AbortSignal){
 await mkdir(root,{recursive:true});
 for(const entry of await readdir(root,{withFileTypes:true})){
  if(!entry.isDirectory()||!/^pack-[a-z\d]+$/i.test(entry.name))continue;
  const worker=await verifiedWorker(join(root,entry.name));
  if(worker)return worker;
 }
 const response=await fetch('https://github.com/h4ckf0r0day/obscura/releases/download/'+version+'/'+asset,{signal});
 if(!response.ok||!response.body)throw new Error('Obscura download failed (HTTP '+response.status+')');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];
 const hash=createHash('sha256');
 let size=0;
 try{
  for(let chunk=await reader.read();!chunk.done;chunk=await reader.read()){
   size+=chunk.value.byteLength;
   if(size>archiveSize)throw new Error('Obscura download exceeds the pinned archive size');
   hash.update(chunk.value);
   chunks.push(chunk.value);
  }
 }finally{
  await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
 if(size!==archiveSize||hash.digest('hex')!==archiveHash)throw new Error('Obscura archive did not match the pinned release');
 const zip=await JSZip.loadAsync(Buffer.concat(chunks));
 const files=Object.values(zip.files).filter(entry=>!entry.dir&&entry.unsafeOriginalName===entry.name&&packFile(entry.name));
 if(!files.some(entry=>entry.name===workerName))throw new Error('Obscura archive is missing its renderer worker');
 const directory=await mkdtemp(join(root,'pack-'));
 try{
  for(const file of files){
   const bytes=await file.async('nodebuffer');
   signal.throwIfAborted();
   await writeFile(join(directory,file.name),bytes,{flag:'wx'});
  }
  await rememberInstallation(join(directory,'verified.json'),archiveHash,files.map(file=>join(directory,file.name)).sort());
  const worker=await verifiedWorker(directory);
  if(!worker)throw new Error('Could not verify the installed Obscura worker');
  return worker;
 }catch(error){
  await rm(directory,{recursive:true,force:true}).catch(()=>{});
  throw error;
 }
}

function publicUrl(value:string){
 const url=new URL(value),hostname=url.hostname.replace(/^\[|\]$/g,'');
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||hostname==='localhost'||hostname.endsWith('.localhost')||isIP(hostname)&&!publicAddress(hostname)){
  throw new ToolError('URL_NOT_ALLOWED','Obscura requires a public HTTP or HTTPS page');
 }
 return url.href;
}

export class WindowsObscura {
 private readonly directory;
 private preparing?:Promise<string>;
 private executable?:string;
 private active=0;

 constructor(private app:AppContext,private stopping:AbortSignal){
  this.directory=join(app.dataDirectory,'search','obscura',version);
 }

 prepare(){
  if(this.executable)return Promise.resolve(this.executable);
  this.preparing??=installWorker(this.directory,AbortSignal.any([this.stopping,AbortSignal.timeout(180_000)]))
   .then(executable=>this.executable=executable)
   .finally(()=>{this.preparing=undefined;});
  return this.preparing;
 }

 readonly render:PageRenderer=async(address,maxChars,callerSignal,allowHost)=>{
  const url=publicUrl(address),signal=AbortSignal.any([callerSignal,this.stopping]);
  signal.throwIfAborted();
  const executable=this.executable;
  if(!executable)throw new ToolError('OBSCURA_UNAVAILABLE','Obscura is still being prepared or its installation failed. Check Windows runtime status.');
  if(this.active>=4)throw new ToolError('OBSCURA_BUSY','Obscura is processing other pages. Try again shortly.');
  const proxy=new BrowserEgress(allowHost);
  this.active++;
  try{
   const route=await proxy.start();
   signal.throwIfAborted();
   const proxyUrl=new URL(route.server);
   proxyUrl.username=route.username;
   proxyUrl.password=route.password;
   const env:NodeJS.ProcessEnv={OBSCURA_PROXY:proxyUrl.href};
   for(const key of ['SystemRoot','WINDIR','TEMP','TMP']){
    if(process.env[key])env[key]=process.env[key];
   }
   // The released stdio worker leaves local files and private networking disabled.
   const child=spawn(executable,[],{cwd:dirname(executable),env,windowsHide:true,stdio:['pipe','pipe','ignore'],signal});
   const closed=new Promise<void>(resolve=>child.once('close',()=>resolve()));
   child.on('error',()=>{});
   child.stdin.on('error',()=>{});
   registerOwnedProcess(this.app,child,'obscura',executable);
   const output=createInterface({input:child.stdout,crlfDelay:Infinity});
   const lines=output[Symbol.asyncIterator]();
   let outputBytes=0;
   child.stdout.on('data',(chunk:Buffer)=>{
    outputBytes+=chunk.length;
    if(outputBytes>512*1024)child.kill();
   });
   const command=async(input:Record<string,unknown>)=>{
    signal.throwIfAborted();
    child.stdin.write(JSON.stringify(input)+'\n');
    const {done,value}=await lines.next();
    signal.throwIfAborted();
    if(done||outputBytes>512*1024)throw new ToolError('OBSCURA_RESPONSE','Obscura did not return a complete page result');
    const reply=workerReply.safeParse(JSON.parse(value));
    if(!reply.success||!reply.data.ok)throw new ToolError('OBSCURA_RESPONSE','Obscura could not read the page');
    return reply.data.result;
   };
   try{
    await once(child,'spawn',{signal});
    const page=navigation.parse(await command({cmd:'navigate',url,waitUntil:'networkidle2'}));
    const finalUrl=publicUrl(page.url);
    if(page.status<200||page.status>=300)throw new ToolError('FETCH_FAILED','Page returned HTTP '+page.status);
    // This is a fixed, read-only DOM extraction. No tool argument becomes JavaScript.
    const limit=Math.max(1,Math.min(30_001,Math.floor(maxChars)+1));
    const result=extracted.parse(await command({cmd:'evaluate',expression:
     `(() => {
       const main=document.querySelector('article,main,[role="main"]');
       const text=main?.innerText?.trim()||'';
       return {url:location.href,text:(text.length>=80?text:document.body?.innerText||text).trim().slice(0,${limit})};
      })()`}));
    if(publicUrl(result.url)!==finalUrl)throw new ToolError('OBSCURA_NAVIGATION','The page changed while Obscura was reading it');
    return {url:finalUrl,title:page.title.trim().slice(0,300),text:result.text};
   }finally{
    output.close();
    child.stdin.destroy();
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await closed;
   }
  }finally{
   this.active--;
   await proxy.close();
  }
 };
}

export function obscuraRenderer(app:AppContext):PageRenderer|undefined{
 return (app.ephemeral.get('windowsObscura') as WindowsObscura|undefined)?.render;
}

export function registerWindowsObscura(app:FastifyInstance,context:AppContext){
 if(process.platform!=='win32'||process.arch!=='x64')return undefined;
 const existing=context.ephemeral.get('windowsObscura') as WindowsObscura|undefined;
 if(existing)return existing;
 const stopping=new AbortController();
 const obscura=new WindowsObscura(context,stopping.signal);
 context.ephemeral.set('windowsObscura',obscura);
 app.addHook('preClose',async()=>stopping.abort());
 app.addHook('onListen',async()=>{
  context.ephemeral.set('obscuraHealth',{ready:false,starting:true});
  void obscura.prepare().then(()=>{
   context.ephemeral.set('obscuraHealth',{ready:true});
  },error=>{
   if(!stopping.signal.aborted){
    context.ephemeral.set('obscuraHealth',{ready:false,error:(error instanceof Error?error.message:String(error)).slice(0,1000)});
   }
  });
 });
 return obscura;
}
