import {execFile} from 'node:child_process';
import {access,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import type {AppContext} from '../app.ts';
import {projectKey,registerFile,safePath,workspaceRoot} from '../tools/files.ts';
import {ToolError,type ToolContext} from '../tools/registry.ts';
import {office} from '../../runtime/worker/genoffice.mjs';
import {registerOwnedProcess} from './managed-process.ts';

export class WindowsGenOffice {
 private readonly executable;
 private readonly resources;
 private readonly runner;
 private readonly temp;
 private preparing?:Promise<void>;
 private active=0;
 private ready=false;

 constructor(private app:AppContext){
  const pack=join(app.root,'runtime','windows','genoffice');
  this.executable=join(pack,'GenOffice.exe');
  this.resources=join(pack,'resources');
  this.runner=join(app.root,'runtime','worker','genoffice-runner.cjs');
  this.temp=join(app.dataDirectory,'genoffice','jobs');
 }

 prepare(){
  if(this.ready)return Promise.resolve();
  this.preparing??=Promise.all([
   access(this.executable),access(this.runner),
   access(join(this.resources,'cli','worker-api.cjs')),
   mkdir(this.temp,{recursive:true})
  ]).then(()=>{this.ready=true;}).catch(()=>{
   throw new ToolError('GENOFFICE_PACK_MISSING','This installation is missing the native Windows GenOffice pack.');
  }).finally(()=>{this.preparing=undefined;});
  return this.preparing;
 }

 private run(work:string,input:string,signal:AbortSignal){
  signal.throwIfAborted();
  const env:NodeJS.ProcessEnv={};
  for(const key of ['SystemRoot','WINDIR','PATH','PATHEXT','ProgramFiles','ProgramData']){
   if(process.env[key])env[key]=process.env[key];
  }
  Object.assign(env,{
   HOME:work,USERPROFILE:work,APPDATA:work,LOCALAPPDATA:work,TEMP:work,TMP:work,TMPDIR:work,
   HORIZON_GENOFFICE_RESOURCES:this.resources,GENOFFICE_APP_BIN:this.executable,
   GENOFFICE_ALLOWED_ROOTS:work,GENOFFICE_AUTH_DIR:join(work,'auth'),GENOFFICE_USER_DATA:join(work,'user-data'),
   GENOFFICE_AUDIT_LOG:'off'
  });
  return new Promise<string>((resolve,reject)=>{
   const child=execFile(process.execPath,[this.runner],{
    cwd:work,env,signal,windowsHide:true,timeout:210000,maxBuffer:2*1024*1024
   },(error,stdout)=>error?reject(error):resolve(stdout));
   registerOwnedProcess(this.app,child,'genoffice',process.execPath);
   child.stdin?.on('error',()=>{});
   child.stdin?.end(input);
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
