import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {ToolError,type ToolContext} from '../tools/registry.ts';
import type {AppContext} from '../app.ts';
import {registerOwnedProcess} from './managed-process.ts';

type ComputerPart={type:string;text?:string;mimeType?:string;data?:string};
type ComputerReply={isError?:boolean;content:ComputerPart[]};

class WindowsComputerSession {
 private readonly child;
 private readonly replies;
 private pending?:{resolve:(reply:ComputerReply)=>void;reject:(error:Error)=>void};
 private closed=false;

 constructor(app:AppContext){
  const executable=join(app.root,'runtime','windows','horizon-computer-use.exe');
  const env:NodeJS.ProcessEnv={};
  for(const key of ['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA']){
   if(process.env[key])env[key]=process.env[key];
  }
  this.child=spawn(executable,['horizon-stdio'],{cwd:app.root,env,windowsHide:true,stdio:['pipe','pipe','ignore']});
  registerOwnedProcess(app,this.child,'windows-computer-use',executable);
  this.replies=createInterface({input:this.child.stdout,crlfDelay:Infinity});
  this.replies.on('line',line=>{
   try{
    const reply=JSON.parse(line);
    if(!Array.isArray(reply?.content))throw new Error('Invalid reply');
    this.pending?.resolve(reply);
   }catch{
    this.close(new ToolError('COMPUTER_RESPONSE_INVALID','Windows computer use returned an invalid response. Reopen the app observation.'));
   }
  });
  this.child.on('error',()=>this.close(new ToolError('COMPUTER_RUNTIME_MISSING','The Windows Open Computer Use helper could not start. Use a Windows package that includes the helper.')));
  this.child.stdin.on('error',()=>this.close());
  this.child.on('exit',()=>this.close());
  this.replies.on('close',()=>this.close());
 }

 async started(){await once(this.child,'spawn');}

 close(error=new ToolError('COMPUTER_SESSION_CLOSED','The Windows computer session closed. Observe the target again before sending another action.')){
  if(this.closed)return;
  this.closed=true;
  this.pending?.reject(error);
  this.replies.close();
  this.child.stdin.destroy();
  this.child.kill();
 }

 async request(tool:string,args:unknown,signal:AbortSignal){
  signal.throwIfAborted();
  if(this.closed)throw new ToolError('COMPUTER_SESSION_CLOSED','Observe the target again before sending another action.');
  if(this.pending)throw new ToolError('COMPUTER_BUSY','Wait for the previous Windows computer action.');
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(45000)]);
  const abort=()=>this.close(new ToolError('COMPUTER_INTERRUPTED','Windows computer use was interrupted. Observe the target before deciding whether to retry.'));
  try{
   return await new Promise<ComputerReply>((resolve,reject)=>{
    this.pending={resolve,reject};
    timeout.addEventListener('abort',abort,{once:true});
    this.child.stdin.write(JSON.stringify({tool,args})+'\n');
   });
  }finally{
   timeout.removeEventListener('abort',abort);
   this.pending=undefined;
  }
 }
}

const idleKey='windowsComputerUse:idle';
export async function warmWindowsComputerUse(app:AppContext,signal:AbortSignal){
 signal.throwIfAborted();
 const session=new WindowsComputerSession(app);
 const close=()=>session.close();
 signal.addEventListener('abort',close,{once:true});
 try{
  await session.started();
  signal.throwIfAborted();
  app.ephemeral.set(idleKey,session);
 }catch(error){
  signal.removeEventListener('abort',close);
  session.close();
  throw error;
 }
}

export function closeWindowsComputerUse(ctx:{app:ToolContext['app'];runId:string}){
 const key='windowsComputerUse:'+ctx.runId;
 (ctx.app.ephemeral.get(key) as WindowsComputerSession|undefined)?.close();
 ctx.app.ephemeral.delete(key);
}

export async function windowsComputerUse(tool:string,args:Record<string,unknown>,ctx:ToolContext){
 const key='windowsComputerUse:'+ctx.runId;
 let session=ctx.app.ephemeral.get(key) as WindowsComputerSession|undefined;
 if(!session){
  if(!['list_apps','get_app_state'].includes(tool))throw new ToolError('COMPUTER_OBSERVATION_REQUIRED','Inspect the target app before sending a Windows computer action.');
  const idle=ctx.app.ephemeral.get(idleKey) as WindowsComputerSession|undefined;
  session=idle??new WindowsComputerSession(ctx.app);
  ctx.app.ephemeral.delete(idleKey);
  ctx.app.ephemeral.set(key,session);
 }
 let result:ComputerReply;
 try{result=await session.request(tool,{...args,...(tool==='get_app_state'&&!ctx.vision?{include_screenshot:false}:{})},ctx.signal);}
 catch(error){
  if((error as ToolError).code!=='COMPUTER_BUSY')closeWindowsComputerUse(ctx);
  throw error;
 }
 const text=result.content.filter(item=>item.type==='text').map(item=>item.text??'').join('\n').slice(0,16000);
 if(result.isError)throw new ToolError('COMPUTER_FAILED',text||'Open Computer Use could not perform the operation');
 const image=ctx.vision?result.content.find(item=>item.type==='image'&&item.mimeType==='image/png')?.data:undefined;
 if(!image)return {text,native:true};
 const bytes=Buffer.from(image,'base64');
 if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw new ToolError('INVALID_SCREENSHOT','Windows Open Computer Use did not return a valid PNG');
 return {text,native:true,screenshot:{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),image}};
}
