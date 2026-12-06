import type {AppContext} from '../app.ts';
import type {SearchConnection,WindowsSearxng} from './windows-searxng.ts';

export const LOCAL_SEARXNG_URL='http://127.0.0.1:8081';

function configuredUrl(settings:Record<string,unknown>){
 return String(settings.searchUrl??'').trim()||LOCAL_SEARXNG_URL;
}

export function usesManagedSearch(settings:Record<string,unknown>){
 return settings.webSearchEnabled!==false
  && ['auto','searxng'].includes(String(settings.searchProvider??'auto'))
  && configuredUrl(settings).replace(/\/+$/,'')===LOCAL_SEARXNG_URL;
}

export async function searxngConnection(app:AppContext,settings:Record<string,unknown>,signal?:AbortSignal):Promise<SearchConnection>{
 signal?.throwIfAborted();
 const service=app.ephemeral.get('windowsSearxng') as WindowsSearxng|undefined;
 if(!service||!usesManagedSearch(settings))return {url:configuredUrl(settings)};
 let abort=()=>{};
 try{
  const pending=service.start();
  if(!signal)return await pending;
  return await Promise.race([pending,new Promise<never>((_,reject)=>{
   abort=()=>reject(signal.reason);
   signal.addEventListener('abort',abort,{once:true});
   if(signal.aborted)abort();
  })]);
 }finally{signal?.removeEventListener('abort',abort);}
}
