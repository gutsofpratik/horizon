import {useEffect,useRef,useState} from 'react';
import {Pause,Play,Square,Volume2} from 'lucide-react';

type Status='idle'|'playing'|'paused';
let activeStop:(()=>void)|undefined;

export function spokenResponse(text:string){
 return text
  .replace(/\x60\x60\x60[^\n]*\n[\s\S]*?\x60\x60\x60/g,' Code block. ')
  .replace(/!\[([^\]]*)\]\([^\n)]*\)/g,'$1')
  .replace(/\[([^\]]+)\]\([^\n)]*\)/g,'$1')
  .replace(/^\s*(?:#{1,6}\s+|>\s*)/gm,'')
  .replace(/\[(?:\d+(?:\s*[,–-]\s*\d+)*|S\d+)\]/gi,'')
  .replace(/[\x60*_~]/g,'')
  .replace(/\s+/g,' ').trim();
}

export function ReadAloud({text,settings}:{text:string;settings?:{voiceLanguage?:string;voiceRate?:number;voiceURI?:string}}){
 const [status,setStatus]=useState<Status>('idle'),[error,setError]=useState('');
 const owned=useRef<SpeechSynthesisUtterance|undefined>(undefined);
 const dispose=useRef<(()=>void)|undefined>(undefined);
 useEffect(()=>()=>{dispose.current?.();},[]);
 const start=()=>{
  setError('');
  if(!('speechSynthesis' in window)){setError('Read aloud is unavailable on this device.');return;}
  const spoken=spokenResponse(text);
  if(!spoken)return;
  activeStop?.();
  const engine=window.speechSynthesis;
  const utterance=new SpeechSynthesisUtterance(spoken);
  utterance.lang=settings?.voiceLanguage??navigator.language;
  utterance.rate=settings?.voiceRate??1;
  const voice=engine.getVoices().find(item=>item.voiceURI===settings?.voiceURI);
  if(voice)utterance.voice=voice;
  const release=(update:boolean)=>{
   if(owned.current!==utterance)return;
   owned.current=undefined;
   activeStop=undefined;
   dispose.current=undefined;
   if(update)setStatus('idle');
  };
  const stop=(update:boolean)=>{release(update);engine.cancel();};
  activeStop=()=>stop(true);
  dispose.current=()=>stop(false);
  owned.current=utterance;
  utterance.onend=()=>release(true);
  utterance.onerror=event=>{
   if(owned.current!==utterance)return;
   release(true);
   if(event.error!=='interrupted'&&event.error!=='canceled')setError('Read aloud could not play this response. Check the system speech settings and try again.');
  };
  engine.resume();
  setStatus('playing');
  engine.speak(utterance);
 };
 return <>
  {status==='idle'?<button type="button" aria-label="Read aloud" title="Read aloud" disabled={!text.trim()} onClick={start}><Volume2 size={15}/></button>:<>
   <span className="read-aloud-state" role="status">{status==='paused'?'Read aloud paused':'Reading this response'}</span>
   <button type="button" aria-label={status==='paused'?'Resume read aloud':'Pause read aloud'} title={status==='paused'?'Resume':'Pause'} onClick={()=>{
    if(status==='paused'){window.speechSynthesis.resume();setStatus('playing');}
    else{window.speechSynthesis.pause();setStatus('paused');}
   }}>{status==='paused'?<Play size={15}/>:<Pause size={15}/>}</button>
   <button type="button" aria-label="Stop read aloud" title="Stop" onClick={()=>activeStop?.()}><Square size={14}/></button>
  </>}
  {error&&<span className="message-error" role="alert">{error}</span>}
 </>;
}
