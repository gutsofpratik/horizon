import {useState} from 'react';
import {Layers3} from 'lucide-react';
import {modelDisplayName} from './model-names';
import {SettingsDialog} from '../settings/SettingsDialog';

type SourceMessage={id:string;role:string;at?:string};
type SourceFile={id?:string;name:string;source?:string;state:string};
type Round={
 round:number;model:string;contextTokens?:number;compactionRevision:number;
 contextSource?:{messages:SourceMessage[];files:SourceFile[];totalMessages:number;memorySelected:boolean;projectInstructions:boolean;compacted:boolean};
};
const states:Record<string,string>={
 unavailable:'Unavailable in this workspace',
 'image-included':'Image included in the prepared input',
 'text-included':'Text excerpt included',
 'project-text-included':'Project text excerpt included',
 'history-omitted':'Source turn left out of this model call',
 'available-to-tools':'Registered file, available through workspace tools',
 'budget-omitted':'Excerpt left out of the prepared input',
};
export function ContextUsed({conversationId,rounds}:{conversationId:string;rounds:Round[]}){
 const [open,setOpen]=useState(false),[index,setIndex]=useState(-1);
 const available=rounds.filter(item=>item.contextSource);
 if(!available.length)return null;
 const selected=available[index]??available.at(-1)!;
 const source=selected.contextSource!;
 const messageLink=(id:string)=>'/chat/'+encodeURIComponent(conversationId)+'?message='+encodeURIComponent(id);
 const display=modelDisplayName(selected.model);
 return <>
  <button type="button" title="Context used for this reply" aria-label="Context used for this reply" onClick={()=>{setIndex(-1);setOpen(true);}}><Layers3 size={15}/></button>
  {open&&<SettingsDialog title="Context used" onClose={()=>setOpen(false)}>
   {available.length>1&&<label>Model call<select value={index<0?available.length-1:index} onChange={event=>setIndex(Number(event.target.value))}>{available.map((round,i)=><option value={i} key={i}>Call {round.round+1}</option>)}</select></label>}
   <dl className="settings-facts">
    <div><dt>Model</dt><dd>{display}</dd></div>
    {selected.contextTokens&&<div><dt>Context limit</dt><dd>{selected.contextTokens.toLocaleString()} tokens</dd></div>}
    <div><dt>History</dt><dd>{source.compacted?'A saved summary and recent context':'Conversations within the model’s context limit'}</dd></div>
    {source.projectInstructions&&<div><dt>Project</dt><dd>Project instructions included</dd></div>}
    {source.memorySelected&&<div><dt>Memory</dt><dd>Selected saved memories included</dd></div>}
   </dl>
   {source.messages.length>0&&<details><summary>Conversation turns ({source.messages.length})</summary><ul>{source.messages.map((item,i)=><li key={item.id}><a href={messageLink(item.id)}>{item.role==='user'?'User message':'Horizon response'} {item.at?new Date(item.at).toLocaleString():i+1}</a></li>)}</ul></details>}
   {source.files.length>0&&<details open><summary>Workspace files ({source.files.length})</summary><ul>{source.files.map((file,i)=><li key={i}>
    {file.id?<a href={'/api/files/'+encodeURIComponent(file.id)} onClick={()=>setOpen(false)}>{file.name}</a>:file.name}
    <small> · {states[file.state]??file.state}</small>
    {file.source&&<small> · <a href={messageLink(file.source)}>Source message</a></small>}
   </li>)}</ul></details>}
  </SettingsDialog>}
 </>;
}
