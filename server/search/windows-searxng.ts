import {execFile,spawn} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createInterface} from 'node:readline';
import {promisify} from 'node:util';
import JSZip from 'jszip';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {installationVerified,rememberInstallation} from '../runtime/installation-stamp.ts';
import {registerOwnedProcess} from '../runtime/managed-process.ts';
import {LOCAL_SEARXNG_URL,usesManagedSearch} from './connection.ts';

const revision='41017942909eb759cf3f0ed820d7b8001582ef0a';
const digest='3d57d0f96b5e04f4b153bf2dee57abd295e1e62cfe6ad78117cca0760aa5a5e9';
const waitress='waitress==3.0.2';
const timezoneData='tzdata==2026.6';
const exec=promisify(execFile);

export type SearchConnection={url:string;authorization?:string};

function pythonEnv(){
 const env:NodeJS.ProcessEnv={PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',PIP_CONFIG_FILE:'NUL'};
 for(const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','HTTP_PROXY','HTTPS_PROXY','NO_PROXY','SSL_CERT_FILE']){
  if(process.env[key])env[key]=process.env[key];
 }
 return env;
}

async function installSource(root:string,signal:AbortSignal){
 const installed=join(root,'source');
 if(await access(join(installed,'searx','version_frozen.py')).then(()=>true,()=>false))return installed;
 const url='https://codeload.github.com/searxng/searxng/zip/'+revision;
 const response=await fetch(url,{signal});
 if(!response.ok||!response.body)throw new Error('SearXNG source download failed (HTTP '+response.status+')');
 const chunks:Uint8Array[]=[];
 let size=0;
 for await(const chunk of response.body as unknown as AsyncIterable<Uint8Array>){
  size+=chunk.byteLength;
  if(size>25*1024*1024)throw new Error('The SearXNG source archive exceeds the expected size');
  chunks.push(chunk);
 }
 const bytes=Buffer.concat(chunks);
 if(createHash('sha256').update(bytes).digest('hex')!==digest)throw new Error('SearXNG source checksum did not match');
 const archive=await JSZip.loadAsync(bytes);
 const prefix='searxng-'+revision+'/';
 const stage=await mkdtemp(join(root,'source-'));
 try{
  for(const item of Object.values(archive.files)){
   if(item.dir||!item.name.startsWith(prefix)||item.unsafeOriginalName!==item.name)continue;
   const path=item.name.slice(prefix.length).split('/');
   if(!['searx','LICENSE','requirements.txt'].includes(path[0]))continue;
   if(path.some(part=>!part||part==='.'||part==='..'||/[<>:"\\|?*\x00-\x1f]|[. ]$/u.test(part)))continue;
   const target=join(stage,...path);
   await mkdir(dirname(target),{recursive:true});
   await writeFile(target,await item.async('nodebuffer'),{flag:'wx'});
  }
  // The pinned source imports the POSIX-only pwd module only for Valkey error logging.
  const valkey=join(stage,'searx','valkeydb.py');
  const original=await readFile(valkey,'utf8');
  const unixLog=/^        _pw = pwd\.getpwuid\(os\.getuid\(\)\)\r?\n        logger\.exception\([^\r\n]+\)$/m;
  if(!/^import pwd\r?$/m.test(original)||!unixLog.test(original))throw new Error('SearXNG Windows compatibility patch no longer matches');
  await writeFile(valkey,original.replace(/^import pwd\r?\n/m,'').replace(unixLog,"        logger.exception(\"Can't connect to Valkey\")"));
  await writeFile(join(stage,'searx','version_frozen.py'),[
   'VERSION_STRING = "2026.12.6+4101794"',
   'VERSION_TAG = VERSION_STRING',
   'DOCKER_TAG = "2026.12.6-4101794"',
   'GIT_URL = "https://github.com/searxng/searxng"',
   'GIT_BRANCH = "master"',
   ''
  ].join('\n'),{flag:'wx'});
  signal.throwIfAborted();
  await rename(stage,installed);
  return installed;
 }finally{
  await rm(stage,{recursive:true,force:true}).catch(()=>{});
 }
}

export class WindowsSearxng {
 private active?:SearchConnection;
 private starting?:Promise<SearchConnection>;
 private preparing?:Promise<{root:string;source:string;python:string;env:NodeJS.ProcessEnv}>;

 constructor(private app:AppContext,private stopping:AbortSignal){}

 start(){
  if(this.active)return Promise.resolve(this.active);
  this.starting??=this.launch().finally(()=>{this.starting=undefined;});
  return this.starting;
 }

 prepare(){
  this.preparing??=this.install().finally(()=>{this.preparing=undefined;});
  return this.preparing;
 }

 private async install(){
  const signal=AbortSignal.any([this.stopping,AbortSignal.timeout(275000)]);
  signal.throwIfAborted();
  const root=join(this.app.dataDirectory,'search','searxng',revision+'-win1');
  await mkdir(root,{recursive:true});
  const source=await installSource(root,signal);
  const python=join(root,'python','Scripts','python.exe');
  const requirements=join(source,'requirements.txt');
  const stamp=join(root,'verified.json');
  const env=pythonEnv();
  const assets=[python,requirements];
  const packages=waitress+' '+timezoneData;
  const verified=await installationVerified(stamp,packages,assets);
  if(!verified){
   if(!await access(python).then(()=>true,()=>false)){
    const base=process.env.OPENCLAUDE_PYTHON??'python.exe';
    await this.setupCommand(base,['-I','-m','venv',join(root,'python')],root,env,signal);
   }
   await this.setupCommand(python,[
    '-I','-m','pip','install','--disable-pip-version-check','--no-input','--only-binary=:all:',
    '--index-url','https://pypi.org/simple','-r',requirements,waitress,timezoneData
   ],root,env,signal);
   await rememberInstallation(stamp,packages,assets);
  }
  return {root,source,python,env};
 }

 private async launch(){
  const {root,source,python,env}=await this.prepare();
  const signal=AbortSignal.any([this.stopping,AbortSignal.timeout(45000)]);
  const token=randomBytes(32).toString('hex');
  const config=join(root,'settings.yml');
  await writeFile(config,[
   'use_default_settings: true',
   'general:',
   '  instance_name: Horizon SearXNG',
   '  enable_metrics: false',
   'search:',
   '  formats: [json]',
   'outgoing:',
   '  request_timeout: 8.0',
   '  max_request_timeout: 12.0',
   'server:',
   '  secret_key: "'+randomBytes(32).toString('hex')+'"',
   '  limiter: false',
   '  image_proxy: false',
   'valkey:',
   '  url: false',
   ''
  ].join('\n'));
  signal.throwIfAborted();
  const runner=join(this.app.root,'runtime','searxng','windows.py');
  const child=spawn(python,['-I','-u',runner,source],{
   cwd:root,windowsHide:true,
   env:{...env,SEARXNG_SETTINGS_PATH:config,HORIZON_SEARXNG_TOKEN:token},
   stdio:['ignore','pipe','pipe'],
  });
  registerOwnedProcess(this.app,child,'searxng',python);
  const stop=()=>child.kill();
  this.stopping.addEventListener('abort',stop,{once:true});
  if(this.stopping.aborted)stop();
  let stderr='';
  child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-3000);});
  const endpoint=await new Promise<SearchConnection>((resolve,reject)=>{
   const deadline=AbortSignal.any([signal,AbortSignal.timeout(45000)]);
   const lines=createInterface({input:child.stdout});
   let connection:SearchConnection|undefined;
   const abort=()=>{stop();reject(new Error('SearXNG did not start in time'));};
   deadline.addEventListener('abort',abort,{once:true});
   if(deadline.aborted)abort();
   lines.on('line',line=>{
    if(connection||deadline.aborted)return;
    try{
     const port=JSON.parse(line)?.horizon_searxng_port;
     if(!Number.isInteger(port)||port<1024||port>65535)return;
     connection={url:'http://127.0.0.1:'+port,authorization:'Bearer '+token};
     this.active=connection;
     if(usesManagedSearch(this.app.store.get('settings','main')??{})){
      this.app.ephemeral.set('searchHealth',{ready:true,provider:connection.url});
     }
     deadline.removeEventListener('abort',abort);
     resolve(connection);
    }catch{}
   });
   const ended=(error?:Error)=>{
    deadline.removeEventListener('abort',abort);
    this.stopping.removeEventListener('abort',stop);
    if(this.active===connection)this.active=undefined;
    if(connection&&this.app.ephemeral.get('searchHealth')?.provider===connection.url){
     this.app.ephemeral.set('searchHealth',{ready:false,provider:connection.url,error:'The local SearXNG service stopped'});
    }
    if(!connection)reject(new Error('SearXNG could not start: '+(stderr.trim().slice(-700)||error?.message||'process exited')));
   };
   child.once('error',ended);
   child.once('close',()=>ended());
  });
  return endpoint;
 }

 private async setupCommand(binary:string,args:string[],cwd:string,env:NodeJS.ProcessEnv,signal:AbortSignal){
  const pending=exec(binary,args,{cwd,env,signal,windowsHide:true,maxBuffer:2*1024*1024});
  registerOwnedProcess(this.app,pending.child,'searxng-setup',binary);
  try{await pending;}
  catch(error){
   signal.throwIfAborted();
   const details=(error as {stderr?:string}).stderr?.trim().slice(-500);
   throw new Error('SearXNG Python setup failed'+(details?': '+details:'. Check the bundled Python runtime.'));
  }
 }
}

export function registerManagedSearch(app:FastifyInstance,context:AppContext){
 if(process.platform!=='win32')return undefined;
 const existing=context.ephemeral.get('windowsSearxng') as WindowsSearxng|undefined;
 if(existing)return existing;
 const stopping=new AbortController();
 const searxng=new WindowsSearxng(context,stopping.signal);
 context.ephemeral.set('windowsSearxng',searxng);
 app.addHook('preClose',async()=>stopping.abort());
 app.addHook('onListen',async()=>{
  const settings=context.store.get('settings','main');
  if(!usesManagedSearch(settings??{}))return;
  context.ephemeral.set('searchHealth',{ready:false,starting:true,provider:LOCAL_SEARXNG_URL});
  void searxng.start().catch(error=>{
   if(!stopping.signal.aborted){
    context.ephemeral.set('searchHealth',{ready:false,provider:LOCAL_SEARXNG_URL,error:(error instanceof Error?error.message:String(error)).slice(0,1000)});
   }
  });
 });
 return searxng;
}
