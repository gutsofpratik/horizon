import {spawn} from 'node:child_process';
import {access,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import type {AppContext} from '../app.ts';
import {projectKey,registerFile,safePath,workspaceRoot} from '../tools/files.ts';
import {ToolError,type ToolContext} from '../tools/registry.ts';
import {office} from '../../runtime/worker/genoffice.mjs';
import {registerOwnedProcess} from './managed-process.ts';

export class WindowsGenOffice {
 private readonly packs;
 private executable='';
 private resources='';
 private readonly runner;
 private readonly temp;
 private preparing?:Promise<void>;
 private active=0;
 private ready=false;
 private issue?:string;

 constructor(private app:AppContext){
  this.packs=[
   join(app.root,'runtime','windows','genoffice'),
   join(app.root,'.local','runtime-packs','genoffice-0.13.886'),
  ];
  this.runner=join(app.root,'runtime','worker','genoffice-runner.cjs');
  this.temp=join(app.dataDirectory,'genoffice','jobs');
 }

 availability(){return this.ready?null:this.issue??(this.preparing?'GenOffice is starting.':null);}

 prepare(stopping?:AbortSignal){
  if(this.ready)return Promise.resolve();
  if(this.preparing)return this.preparing;
  this.issue=undefined;
  this.preparing=(async()=>{
   const deadline=AbortSignal.timeout(30000);
   const signal=stopping?AbortSignal.any([stopping,deadline]):deadline;
   signal.throwIfAborted();
   await Promise.all([access(this.runner),mkdir(this.temp,{recursive:true})]);
   for(const pack of this.packs){
    const resources=join(pack,'resources'),executable=join(pack,'GenOffice.exe');
    const present=await Promise.all([
     access(executable),access(join(resources,'cli','worker-api.cjs')),access(join(resources,'wasm','pdfium.wasm')),
    ]).then(()=>true,()=>false);
    if(!present)continue;
    this.executable=executable;
    this.resources=resources;
    break;
   }
   if(!this.executable)throw new ToolError('GENOFFICE_PACK_MISSING','This installation is missing the native Windows GenOffice pack.');
   const result=await office('document_formats',{},{
    workspace:this.temp,temp:this.temp,resolvePath:(path:string)=>safePath(this.temp,path),
    run:(work,input)=>this.run(work,input,signal),
   });
   if(typeof result.summary!=='string'||!result.summary.trim())throw new ToolError('GENOFFICE_WORKER_UNAVAILABLE','The GenOffice worker did not respond with its supported formats.');
   this.ready=true;
  })().catch((fault:Error)=>{
   this.issue=fault.message;
   this.executable='';
   this.resources='';
   throw fault;
  }).finally(()=>{this.preparing=undefined;});
  return this.preparing;
 }

 private async run(work:string,input:string,signal:AbortSignal){
  signal.throwIfAborted();
  const userData=join(work,'user-data');
  await mkdir(userData,{recursive:true});
  signal.throwIfAborted();
  const env:NodeJS.ProcessEnv={};
  // Chromium needs the Windows profile path. GenOffice's application data
  // and renderer profile still live in this job's scratch directory.
  for(const key of ['SystemRoot','WINDIR','PATH','PATHEXT','ProgramFiles','ProgramData','USERPROFILE']){
   if(process.env[key])env[key]=process.env[key];
  }
  Object.assign(env,{
   HOME:work,APPDATA:work,LOCALAPPDATA:work,TEMP:work,TMP:work,TMPDIR:work,
   HORIZON_GENOFFICE_RESOURCES:this.resources,GENOFFICE_APP_BIN:this.executable,
   GENOFFICE_ALLOWED_ROOTS:work,GENOFFICE_AUTH_DIR:join(work,'auth'),GENOFFICE_USER_DATA:userData,
   GENOFFICE_AUDIT_LOG:'off'
  });
  const supervisor=this.app.ephemeral.get('processSupervisor');
  if(!supervisor)throw new ToolError('GENOFFICE_PROCESS_OWNER_REQUIRED','The Windows process supervisor must be ready before starting GenOffice.');
  return new Promise<string>((resolve,reject)=>{
   const child=spawn(process.execPath,[this.runner],{cwd:work,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
   registerOwnedProcess(this.app,child,'genoffice',process.execPath);
   const chunks:Buffer[]=[];
   let bytes=0,stderr='',failure:ToolError|undefined,stopping:Promise<void>|undefined;
   const stop=(error:ToolError)=>{
    if(stopping)return;
    failure=error;
    clearTimeout(timer);
    stopping=supervisor.stopChildTree(child).catch((cause:unknown)=>{
     reject(new ToolError('GENOFFICE_STOP_UNCONFIRMED','Horizon could not verify GenOffice stopped. The working files were preserved at '+work+'. '+(cause as Error).message));
    });
   };
   const abort=()=>stop(new ToolError('CANCELLED','GenOffice operation cancelled'));
   const timer=setTimeout(()=>stop(new ToolError('GENOFFICE_TIMEOUT','GenOffice operation timed out')),210000);
   timer.unref();
   const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);};
   signal.addEventListener('abort',abort,{once:true});
   child.stdout.on('data',(chunk:Buffer)=>{
    if(stopping)return;
    bytes+=chunk.length;
    if(bytes>2*1024*1024){stop(new ToolError('GENOFFICE_OUTPUT_LIMIT','GenOffice response exceeded 2 MiB'));return;}
    chunks.push(chunk);
   });
   child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString('utf8')).slice(-8000);});
   child.once('error',error=>{cleanup();if(!stopping)reject(error);});
   child.once('close',async code=>{
    cleanup();
    await stopping;
    if(failure)reject(failure);
    else if(code!==0)reject(new ToolError('GENOFFICE_WORKER_FAILED',stderr.trim()||'GenOffice worker exited with code '+code));
    else resolve(Buffer.concat(chunks).toString('utf8'));
   });
   child.stdin.on('error',()=>{});
   child.stdin.end(input);
   if(signal.aborted)abort();
  });
 }

 async request(operation:string,args:unknown,ctx:ToolContext){
  if(ctx.signal.aborted)throw new ToolError('CANCELLED','GenOffice operation cancelled');
  if(this.active>=2)throw new ToolError('OFFICE_BUSY','Wait for a running GenOffice job to finish.');
  this.active++;
  try{
   await this.prepare();
   const workspace=workspaceRoot(ctx);
   await mkdir(workspace,{recursive:true});
   const resolvePath=(path:string)=>safePath(workspace,path);
   const result=await office(operation,args,{
    workspace,temp:this.temp,resolvePath,run:(work,input)=>this.run(work,input,ctx.signal)
   });
   const files=await Promise.all((result.files??[]).map(async file=>
    registerFile(this.app,await resolvePath(file.path),projectKey(ctx),file.mediaType)
   ));
   return {...result,files,runtime:'genoffice-windows'};
  }finally{this.active--;}
 }
}
