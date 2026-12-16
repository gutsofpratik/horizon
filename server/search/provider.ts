import ipaddr from 'ipaddr.js';
import {searchDuckDuckGo} from './duckduckgo.ts';
import {externalSearchProviders,searchExternal} from './external.ts';
import {createHash} from 'node:crypto';
import {randomUUID} from 'node:crypto';import {isIP} from 'node:net';import type {AppContext} from '../app.ts';import {ToolError} from '../tools/registry.ts';
import {LOCAL_SEARXNG_URL,searxngConnection} from './connection.ts';
const plain=(text:any)=>String(text??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
export function normalizeSearch(body:any,limit:number):any[]{const seen=new Set<string>();const results=[];for(const item of body.results??[]){let url:URL;try{url=new URL(item.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)continue;}catch{continue;}url.hash='';if(seen.has(url.href))continue;seen.add(url.href);results.push({source_id:randomUUID(),title:plain(item.title).slice(0,500),url:url.href,excerpt:plain(item.content).slice(0,2000),retrieved_at:new Date().toISOString()});if(results.length>=limit)break;}return results;}
export function publicAddress(address:string):boolean{
 address=address.toLowerCase().replace(/^\[|\]$/g,'');
 if(!isIP(address))return false;
 try{return ipaddr.process(address).range()==='unicast';}catch{return false;}
}
async function searchSearXNG(endpoint:URL,signal:AbortSignal,authorization?:string){
 let response:Response;try{response=await fetch(endpoint,{signal,redirect:'error',...(authorization?{headers:{Authorization:authorization}}:{})});}catch(error){if(signal.aborted)throw error;throw new ToolError('SEARCH_UNAVAILABLE',`Cannot reach search provider at ${endpoint.origin}: ${(error as Error).message}. Start SearXNG or select Automatic / DuckDuckGo in Settings → Tools & search.`);}
 if(response.status===403)throw new ToolError('SEARCH_JSON_DISABLED','Enable json in the SearXNG search.formats setting');
 if(response.status===429)throw new ToolError('SEARCH_RATE_LIMITED','Search provider is rate limited');
 if(!response.ok)throw new ToolError('SEARCH_UNAVAILABLE',`Search provider returned HTTP ${response.status}`);
 let body:any;try{body=await response.json();}catch{throw new ToolError('SEARCH_RESPONSE_INVALID','Search provider did not return JSON');}
 if(!Array.isArray(body.results))throw new ToolError('SEARCH_RESPONSE_INVALID','Search response is missing results');return body;
}
const searchCacheLifetime=300000;
const searchCacheLimit=128;
export async function searchWeb(app:AppContext,query:string,limit=5,timeRange='any',signal?:AbortSignal,page=1){
 const settings:Record<string,any>=app.store.get('settings','main')??{};
 const mode=settings.searchProvider??'auto';
 if(!['auto','searxng','duckduckgo',...externalSearchProviders].includes(mode))throw new ToolError('SEARCH_CONFIGURATION','Select a valid search provider in Settings');
 signal?.throwIfAborted();
 const cache=app.ephemeral.get('searchResults')??new Map<string,{time:number;data:any}>();
 app.ephemeral.set('searchResults',cache);
 for(const [key,entry] of cache)if(Date.now()-entry.time>=searchCacheLifetime)cache.delete(key);
 const cacheKey=(provider:string,credential?:string)=>JSON.stringify([provider,createHash('sha256').update(credential??'').digest('hex'),query,limit,timeRange,page,settings.searchLanguage??'en',settings.safeSearch??1]);
 const read=(key:string)=>{const cached=cache.get(key);return cached?{...cached.data,cached:true}:undefined;};
 const remember=(key:string,data:any)=>{
  if(data.sources.length){cache.set(key,{time:Date.now(),data});if(cache.size>searchCacheLimit)cache.delete(cache.keys().next().value);}
  return data;
 };
 const finish=(data:any)=>{app.ephemeral.set('searchHealth',{ready:true,provider:data.provider,fallback:data.fallback,lastTest:new Date().toISOString(),results:data.sources.length});return data;};
 const result=(body:any,provider:string,paginationSupported:boolean,fallback=false)=>({query,provider,fallback,sources:normalizeSearch(body,limit),engineWarnings:body.unresponsive_engines??[],cached:false,paginationSupported});
 const makeSignal=(timeout:number)=>signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout);
 const duck=async(fallback:boolean)=>{
  const provider='https://html.duckduckgo.com';
  if(page>1)return result({results:[]},provider,false,fallback);
  const key=cacheKey(provider);
  const cached=read(key);
  if(cached)return {...cached,fallback};
  return remember(key,result(await searchDuckDuckGo(query,timeRange,makeSignal(20000),settings),provider,false,fallback));
 };
 let provider=String(settings.searchUrl??'').trim()||LOCAL_SEARXNG_URL;
 try{
  if(externalSearchProviders.includes(mode)){
   const key=cacheKey(JSON.stringify([mode,settings.searchApiUrl]),settings.searchApiKeys?.[mode]??settings.searchApiKey);
   const cached=read(key);
   if(cached)return finish(cached);
   const response=await searchExternal(settings,query,limit,timeRange,makeSignal(20000),page);
   return finish(remember(key,result(response.body,response.provider,response.paginationSupported)));
  }
  if(mode==='duckduckgo'){provider='https://html.duckduckgo.com';return finish(await duck(false));}
  try{
   const connection=await searxngConnection(app,settings,signal);
   let endpoint:URL;
   try{
    endpoint=new URL('/search',connection.url);
    if(!['http:','https:'].includes(endpoint.protocol)||endpoint.username||endpoint.password)throw new Error('Use HTTP(S)');
   }catch{throw new ToolError('SEARCH_CONFIGURATION','Enter a valid HTTP(S) SearXNG URL in Settings → Web search');}
   provider=endpoint.origin;
   const key=cacheKey(endpoint.href,connection.authorization);
   const cached=read(key);
   if(cached)return finish(cached);
   endpoint.search=new URLSearchParams({q:query,format:'json',language:settings.searchLanguage??'en',safesearch:String(settings.safeSearch??1),pageno:String(page),...(timeRange!=='any'?{time_range:timeRange}:{})}).toString();
   return finish(remember(key,result(await searchSearXNG(endpoint,makeSignal(mode==='auto'?12000:20000),connection.authorization),provider,true)));
  }catch(error){
   if(signal?.aborted||mode!=='auto')throw error;
   provider='https://html.duckduckgo.com';
   try{return finish(await duck(true));}catch(fallbackError){
    const primary=error instanceof Error?error.message:String(error);
    const secondary=fallbackError instanceof Error?fallbackError.message:String(fallbackError);
    throw new ToolError((fallbackError as any)?.code??'SEARCH_UNAVAILABLE',secondary+' (SearXNG fallback reason: '+primary+')');
   }
  }
 }catch(error){app.ephemeral.set('searchHealth',{ready:false,provider,error:(error as Error).message});throw error;}
}
