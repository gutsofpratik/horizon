import {isIP} from 'node:net';
import http from 'node:http';import https from 'node:https';import {lookup} from 'node:dns/promises';import {brotliDecompressSync,gunzipSync,inflateSync} from 'node:zlib';import {parseHTML} from 'linkedom';import {publicAddress} from './provider.ts';import {ToolError} from '../tools/registry.ts';
export function extractPageLinks(html:string,base:string){const {document}=parseHTML(html);const found=new Set<string>();const links:{url:string;text:string}[]=[];for(const anchor of document.querySelectorAll('a[href]')){if(links.length>=100)break;const href=anchor.getAttribute('href')??'';if(!href||href.startsWith('#'))continue;let url:URL;try{url=new URL(href,base);}catch{continue;}if(!['http:','https:'].includes(url.protocol)||url.username||url.password||found.has(url.href))continue;found.add(url.href);links.push({url:url.href,text:(anchor.textContent??'').trim().slice(0,200)});}return links;}
function decodeBody(headers:http.IncomingHttpHeaders,body:Buffer):Buffer{
 if(!body.length)return body;
 const encoding=String(headers['content-encoding']??'').toLowerCase().trim();
 if(encoding==='gzip')return gunzipSync(body);
 if(encoding==='deflate')return inflateSync(body);
 if(encoding==='br')return brotliDecompressSync(body);
 return body;
}
async function publicRequest(url:URL,signal:AbortSignal):Promise<{status:number;headers:http.IncomingHttpHeaders;body:Buffer}>{
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new ToolError('URL_NOT_ALLOWED','Use a public HTTP or HTTPS URL');const hostname=url.hostname.replace(/^\[|\]$/g,'');if(hostname==='localhost'||hostname.endsWith('.localhost')||isIP(hostname)&&!publicAddress(hostname))throw new ToolError('PRIVATE_NETWORK','Use browser tools for scoped local previews');
 return new Promise((resolve,reject)=>{const request=(url.protocol==='https:'?https:http).request(url,{method:'GET',headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,text/plain;q=0.8,*/*;q=0.7','Accept-Language':'en-US,en;q=0.9','Accept-Encoding':'gzip, deflate, br','Sec-Fetch-Dest':'document','Sec-Fetch-Mode':'navigate','Sec-Fetch-Site':'none','Upgrade-Insecure-Requests':'1'},lookup:((host:string,options:any,callback:any)=>{lookup(host,{all:true}).then(addresses=>{if(!addresses.length||addresses.some(item=>!publicAddress(item.address)))throw new ToolError('PRIVATE_NETWORK','Private-network page fetching is disabled');if(options.all)callback(null,addresses);else callback(null,addresses[0].address,addresses[0].family);}).catch(callback);}) as any,signal},response=>{let size=0;const chunks:Buffer[]=[];response.on('data',chunk=>{size+=chunk.length;if(size>10*1024*1024){request.destroy(new ToolError('PAGE_TOO_LARGE','Page exceeds the download limit'));return;}chunks.push(chunk);});response.on('end',()=>{try{resolve({status:response.statusCode??0,headers:response.headers,body:decodeBody(response.headers,Buffer.concat(chunks))});}catch(error){reject(error);}});response.on('error',reject);});request.on('error',reject);request.setTimeout(30000,()=>request.destroy(new ToolError('FETCH_TIMEOUT','Page fetch timed out')));request.end();});
}
export type PageRenderer=(url:string,maxChars:number,signal:AbortSignal,allowHost?:(hostname:string)=>boolean)=>Promise<{url:string;title:string;text:string}>;
type RenderOptions={renderer?:PageRenderer;required?:boolean;allowHost?:(hostname:string)=>boolean};

export async function fetchPage(address:string,maxChars:number,signal:AbortSignal,gate?:(url:URL,signal:AbortSignal)=>Promise<()=>void>,includeLinks=false,render:RenderOptions={}){
 let url=new URL(address);
 const bounded=AbortSignal.any([signal,AbortSignal.timeout(30000)]);
 for(let i=0;i<=5;i++){
  if(render.allowHost&&!render.allowHost(url.hostname))throw new ToolError('RESEARCH_SCOPE','The page or redirect is outside the selected domain filters.');
  const release=await gate?.(url,bounded);
  let response;
  try{response=await publicRequest(url,bounded);}finally{release?.();}
  if(response.status>=300&&response.status<400&&response.headers.location){
   url=new URL(response.headers.location,url);
   continue;
  }
  if(response.status===403)throw new ToolError('FETCH_FAILED','Page returned HTTP 403 (access denied or anti-bot protection; pick another source URL from web_search)');
  if(response.status===404)throw new ToolError('FETCH_FAILED','Page returned HTTP 404 (page not found; use exact URLs returned by web_search)');
  if(response.status<200||response.status>=300)throw new ToolError('FETCH_FAILED','Page returned HTTP '+response.status);
  const type=String(response.headers['content-type']??'');
  if(type.includes('application/pdf'))return {url:url.href,title:url.pathname.split('/').at(-1)??'PDF',bytes:response.body,mediaType:'application/pdf'};
  const html=response.body.toString('utf8');
  if(type.includes('json'))return {url:url.href,title:url.hostname,text:html.slice(0,maxChars),truncated:html.length>maxChars,retrieved_at:new Date().toISOString()};
  const isHtml=type.includes('html')||html.trimStart().startsWith('<');
  let title=url.hostname,text=html,hasScripts=false;
  let renderer:'obscura'|undefined;
  if(isHtml){
   const {document}=parseHTML(html);
   title=(document.querySelector('title')?.textContent??title).trim()||url.hostname;
   hasScripts=[...document.querySelectorAll('script')].some(script=>{
    const type=script.getAttribute('type')?.trim().toLowerCase();
    return !type||type==='module'||type==='text/javascript'||type==='application/javascript';
   });
   for(const element of document.querySelectorAll('script,style,nav,footer,header,noscript,svg'))element.remove();
   const mainText=document.querySelector('article,main,[role="main"]')?.textContent??'';
   text=mainText.trim().length>=80?mainText:document.body?.textContent??'';
  }
  text=text.replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n\n').trim();
  if(isHtml&&!includeLinks&&(render.required||render.renderer&&hasScripts&&text.length<200)){
   try{
    if(!render.renderer)throw new ToolError('OBSCURA_UNAVAILABLE','JavaScript rendering requires the Obscura runtime on Windows desktop');
    const release=await gate?.(url,bounded);
    try{
     const rendered=await render.renderer(url.href,maxChars,bounded,render.allowHost);
     if(render.allowHost&&!render.allowHost(new URL(rendered.url).hostname))throw new ToolError('RESEARCH_SCOPE','The rendered page redirected outside the selected domain filters.');
     if(rendered.text&&(render.required||rendered.text.length>text.length)){
      url=new URL(rendered.url);
      title=rendered.title||title;
      text=rendered.text;
      renderer='obscura';
     }else if(render.required||!text){
      throw new ToolError('OBSCURA_EMPTY','Obscura did not find readable text on this page');
     }
    }finally{release?.();}
   }catch(error){
    signal.throwIfAborted();
    if(render.required||!text)throw error;
   }
  }
  return {url:url.href,title,text:text.slice(0,maxChars),truncated:text.length>maxChars,retrieved_at:new Date().toISOString(),...(renderer?{renderer}:{}),...(includeLinks?{links:extractPageLinks(html,url.href)}:{})};
 }
 throw new ToolError('TOO_MANY_REDIRECTS','Too many page redirects');
}
