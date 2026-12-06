import {useEffect,useState} from 'react';
import {api} from '../app/api';
import inklingArtwork from './inkling-2-mini.svg?raw';

const inklingPath=inklingArtwork.match(/\bd="([^"]+)"/)?.[1];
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
