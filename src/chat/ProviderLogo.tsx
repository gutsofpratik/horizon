import {useEffect,useState} from 'react';
import {api} from '../app/api';

// Inlined path from ./inkling-2-mini.svg so both Vite builds and Node contract tests load without an SVG loader hook.
const inklingPath='M-123-1444l-14 3l-7 6l-4 8l-4 30l-10 10l-14 2h-69l-14 5l-7 12l-2 25l-4 9l-7 5l-30 4l-8 4l-8 12l-2 25l-4 9l-12 7l-29 3l-10 10l-3 15v64l-2 14l-10 10l-29 4l-9 3l-6 8l-2 10v259l4 8l6 6l33 5l11 7l4 18v69l5 14l12 7l25 2l9 4l5 7l4 30l4 8l12 8l25 2l9 4l7 12l3 29l10 10l15 3h64l14 2l10 10l4 29l3 9l8 6l10 2h259l8-4l6-6l5-33l7-11l18-4h69l14-5l7-12l2-25l4-9l7-5l30-4l8-4l8-12l2-25l4-9l12-7l29-3l10-10l3-15v-64l2-14l10-10l29-4l9-3l6-8l2-10v-259l-4-8l-6-6l-33-5l-11-7l-4-18v-69l-5-14l-12-7l-25-2l-9-4l-5-7l-4-30l-4-8l-12-8l-25-2l-9-4l-7-12l-3-29l-10-10l-15-3h-64l-14-2l-10-10l-4-29l-3-9l-8-6l-10-2ZM-1079-560l-7 6l-5 9l-3 27l-5 9l-5 3l-16 2h-122l-18 5l-7 13l-3 27l-6 9l-10 4l-24 2l-8 4l-8 12l-3 28l-6 9l-10 4l-24 2l-8 4l-8 12l-3 27l-5 9l-11 5l-24 2l-8 4l-8 12l-2 27l-6 9l-11 5l-28 3l-10 10l-3 18l-1 132l-6 9l-5 2l-29 4l-9 4l-7 12l-2 23v113l3 18l6 7l9 5l22 1l10 4l4 3l4 11l1 128l3 18l10 9l32 5l9 6l4 10l2 24l4 8l12 8l28 3l9 6l4 10l2 24l4 8l12 8l27 3l9 5l5 11l2 24l4 8l12 8l27 2l9 6l5 11l3 28l10 10l18 3l132 1l9 6l2 5l4 29l4 9l8 5l9 3l253 1l14 7l4 10l4 29l10 9l14 3h67l10 2l8 5l4 7l2 9v123l3 18l5 7l9 5l23 1l9 4l7 8l3 11v353l2 23l10 9l32 5l9 6l5 16l1 68l3 14l9 9l32 5l11 8l3 13v69l3 13l10 10l32 5l8 4l5 12l2 24l7 11l14 5l72 1l14 3l8 10l3 28l7 12l14 5l72 1l14 3l8 10l4 33l6 7l9 4h384l9-4l5-7l5-32l6-9l5-3l11-2l72-1l14-5l7-12l3-27l8-11l18-3l68-1l14-5l7-11l2-23l5-13l12-5l28-4l10-10l3-13v-68l3-14l10-8l33-5l9-9l3-14l1-68l3-14l10-8l33-4l7-6l4-9l2-434l3-9l6-7l36-6l10-10l3-13v-68l4-14l10-8l28-3l8-4l8-12l2-23l3-9l3-4l11-5l313-1l9-3l8-5l4-9l3-27l4-8l8-4l14-2h122l18-5l7-13l3-27l6-9l10-4l24-2l12-7l4-9l3-28l6-9l10-4l24-2l11-7l5-9l3-27l5-9l11-5l24-2l11-7l5-9l2-27l6-9l11-5l24-2l11-7l4-9l2-9l1-136l6-9l5-2l34-6l7-5l4-9v-150l-4-8l-7-6l-32-5l-9-5l-3-5l-2-16v-122l-3-14l-6-7l-9-4l-27-3l-9-6l-4-10l-2-24l-4-8l-12-8l-28-3l-9-6l-4-10l-2-24l-4-8l-12-8l-27-3l-9-5l-5-11l-2-24l-4-8l-12-8l-27-2l-9-6l-5-11l-3-28l-10-10l-18-3l-132-1l-9-6l-2-5l-6-34l-5-7l-9-4l-145-1l-9 2l-7 6l-5 9l-3 27l-5 9l-5 3l-16 2h-122l-18 5l-7 13l-3 27l-6 9l-10 4l-24 2l-12 7l-4 9l-3 28l-6 9l-10 4l-24 2l-11 7l-5 9l-3 27l-5 9l-11 5l-24 2l-11 7l-5 9l-2 27l-6 9l-11 5l-24 2l-11 7l-4 9l-2 9l-1 136l-6 9l-5 2l-29 4l-9 4l-5 8l-3 9l-1 312l-3 9l-6 7l-32 4l-12 7l-4 9l-3 27l-6 9l-15 6h-69l-13 3l-10 10l-6 36l-7 6l-13 3l-408 1l-18-2l-8-5l-4-7l-5-32l-5-8l-9-4l-132-1l-18-4l-7-9l-3-10v-68l-3-14l-9-10l-32-5l-11-8l-3-18l-1-244l-2-9l-6-7l-9-5l-27-3l-9-5l-3-5l-2-16v-122l-5-18l-13-7l-27-3l-9-6l-4-10l-2-24l-4-8l-12-8l-28-3l-9-6l-4-10l-2-24l-4-8l-12-8l-27-3l-9-5l-5-11l-2-24l-4-8l-12-8l-27-2l-9-6l-5-11l-3-28l-10-10l-18-3l-132-1l-9-6l-2-5l-4-29l-4-9l-8-5l-9-3l-131-1Z';
const accountName=/^[a-z0-9][a-z0-9._-]{0,79}$/i;
const families: [RegExp,string][]=[
 [/inkling|thinking[ -]?machines/i,'thinkingmachines'],
 [/qwen|alibaba/i,'Qwen'],
 [/nemotron|nvidia/i,'nvidia'],
 [/\bllama\b|meta-llama/i,'meta-llama'],
 [/\bgpt(?:-|\s|\d)|chatgpt|openai/i,'openai'],
 [/\bclaude|anthropic/i,'anthropic'],
 [/gemma|gemini|google|whisper.*gemini/i,'google'],
 [/mistral|mixtral|codestral/i,'mistralai'],
 [/deepseek/i,'deepseek-ai'],
 [/\bphi(?:[-\s]|\d)|microsoft/i,'microsoft'],
 [/\bgranite|ibm-granite/i,'ibm-granite'],
 [/\bsmollm|huggingfacetb/i,'HuggingFaceTB'],
 [/liquidai|\blfm[\d.-]/i,'LiquidAI'],
 [/cohere|command[- ]r/i,'CohereLabs'],
 [/nousresearch|\bhermes[- \d]/i,'NousResearch'],
 [/\bolmo\b|allenai/i,'allenai'],
 [/\bglm[- \d]|zai-org/i,'zai-org'],
 [/kimi|moonshot/i,'moonshotai'],
 [/minimax/i,'MiniMaxAI'],
 [/\bwhisper\b/i,'openai'],
];
const icons=new Map<string,Promise<string|null>>();

function getPublisherIcon(account:string){
 const key=account.toLowerCase();
 const previous=icons.get(key);
 if(previous)return previous;
 if(icons.size>=256&&!previous)icons.delete(icons.keys().next().value!);
 const pending=api<{url:string|null}>('/model-library/publisher-icon?publisher='+encodeURIComponent(account))
  .then(result=>result.url)
  .catch(()=>{icons.delete(key);return null;});
 icons.set(key,pending);
 return pending;
}

function catalogAccount(name:string,publisher:string,modelId:string,basePublisher:string){
 const namespace=(modelId.includes('/')?modelId:name.includes('/')?name:'').split('/')[0];
 const company=families.find(([pattern])=>pattern.test(name))?.[1];
 return [company,basePublisher,namespace,publisher].find(value=>value&&accountName.test(value))??'';
}

export function ProviderLogo({name='',publisher='',modelId='',basePublisher=''}:{
 name?:string;publisher?:string;modelId?:string;basePublisher?:string;
}){
 const mini=!!inklingPath&&/inkling[ -]2[ -]mini/i.test(name);
 const account=catalogAccount(name,publisher,modelId,basePublisher);
 const [source,setSource]=useState<{account:string;url:string|null}>();
 useEffect(()=>{
  if(mini||!account)return;
  let active=true;
  void getPublisherIcon(account).then(url=>{if(active)setSource({account,url});});
  return ()=>{active=false;};
 },[mini,account]);

 if(mini)return <span className="provider-logo inkling" aria-hidden="true"><svg viewBox="-2273 -2250 4546 4486" fill="currentColor"><path fillRule="evenodd" d={inklingPath}/></svg></span>;
 const url=source?.account===account?source.url:null;
 const letter=(account||publisher||name||'M').trim().charAt(0).toUpperCase();
 return <span className="provider-logo" aria-hidden="true">{url?<img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setSource(current=>current?.url===url?{account,url:null}:current)}/>:<span className="provider-logo-initial">{letter}</span>}</span>;
}
