import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import type {ModelRuntime} from '../models/runtime.ts';
import type {DocumentRuntime} from './documents.ts';
import type {OfficeRuntime} from './office.ts';
import type {WindowsGenOffice} from './windows-genoffice.ts';
import {warmWindowsComputerUse} from './windows-computer-use.ts';
import {usesManagedSearch} from '../search/connection.ts';
import {WindowsSearxng} from '../search/windows-searxng.ts';
import {WindowsObscura} from '../search/windows-obscura.ts';

export function registerWindowsStartup(app:FastifyInstance,context:AppContext){
 const stopping=new AbortController();
 const searxng=new WindowsSearxng(context,stopping.signal);
 context.ephemeral.set('windowsSearxng',searxng);
 const obscura=process.arch==='x64'?new WindowsObscura(context,stopping.signal):undefined;
 if(obscura)context.ephemeral.set('windowsObscura',obscura);
 let startup:Promise<void>|undefined;
 app.addHook('preClose',async()=>stopping.abort());

 const start=()=>{
  const office=context.ephemeral.get('officeRuntime') as OfficeRuntime;
  const documents=context.ephemeral.get('documentRuntime') as DocumentRuntime;
  const inference=context.ephemeral.get('modelRuntime') as ModelRuntime;
  const genoffice=context.ephemeral.get('windowsGenOffice') as WindowsGenOffice;
  const settings=context.store.get('settings','main');
  const model=settings?.providerId==='builtin'&&settings.model
   ?context.store.get('local_models',settings.model)
   :undefined;
  const signal=AbortSignal.any([stopping.signal,AbortSignal.timeout(300000)]);
  const services=[
   ['OfficeCLI',()=>office.prepare()],
   ['PDF runtime',()=>documents.prepare()],
   ['GenOffice',()=>genoffice.prepare(stopping.signal)],
   ['Open Computer Use',()=>warmWindowsComputerUse(context,stopping.signal)],
   ...(obscura?[['Obscura',()=>obscura.prepare()] as const]:[]),
   ...(usesManagedSearch(settings??{})?[['SearXNG',()=>searxng.start()] as const]:[]),
   ...(model?[['Inference',()=>inference.select(model,undefined,signal)] as const]:[])
  ] as const;
  const status:Record<string,{status:'starting'|'ready'|'unavailable';error?:string}>={};
  context.ephemeral.set('nativeStartup',status);
  return Promise.allSettled(services.map(async([name,prepare])=>{
   status[name]={status:'starting'};
   try{
    await prepare();
    status[name]={status:'ready'};
   }
   catch(error){
    if(!stopping.signal.aborted)status[name]={status:'unavailable',error:(error instanceof Error?error.message:String(error)).slice(0,1000)};
   }
  })).then(()=>{});
 };

 app.addHook('onListen',async()=>{startup??=start();});
 app.get('/api/runtime/startup',async()=>{
  startup??=start();
  await startup;
  return {ready:true};
 });
}
