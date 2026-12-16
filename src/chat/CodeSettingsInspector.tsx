import {useEffect,useState} from 'react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';
import {modelDisplayName} from './model-names';

interface SettingsSnapshot {
 workspace:string;execution:string;model?:string;provider?:string;modelSource:string;assistant?:string;
 policy:{profileApproval:string;toolsEnabled:boolean;toolFilter:number|null;webSearch:boolean;remoteApproval:boolean};
 sources:{scope:string;name:string}[];warnings:string[];
}
const approvalLabels:Record<string,string>={ask:'Ask for approval',auto:'Approve permitted operations',full:'Full access'};
export function CodeSettingsInspector({conversationId,onClose}:{conversationId:string;onClose:()=>void}){
 const [view,setView]=useState<SettingsSnapshot>(),[error,setError]=useState('');
 useEffect(()=>{
  const cancel=new AbortController();
  api<SettingsSnapshot>('/conversations/'+encodeURIComponent(conversationId)+'/code-settings',{signal:cancel.signal}).then(row=>{
   if(!cancel.signal.aborted)setView(row);
  }).catch(fault=>{if(!cancel.signal.aborted)setError(fault.message);});
  return()=>cancel.abort();
 },[conversationId]);
 return <SettingsDialog title="Code chat settings" onClose={onClose}>
  {error?<p role="alert" className="message-error">{error}</p>:!view?<p role="status">Reading workspace settings…</p>:<>
   {view.warnings.map(warning=><p role="status" className="form-note" key={warning}>{warning}</p>)}
   <dl className="settings-facts">
    <div><dt>Workspace</dt><dd>{view.workspace}</dd></div>
    <div><dt>Execution</dt><dd>{view.execution}</dd></div>
    <div><dt>Model</dt><dd>{view.model?modelDisplayName(view.model):'Choose a model'} · {view.modelSource}</dd></div>
    <div><dt>Provider</dt><dd>{view.provider??'Unavailable'}</dd></div>
    {view.assistant&&<div><dt>Assistant</dt><dd>{view.assistant}</dd></div>}
   </dl>
   <h3>Tool permissions</h3>
   <dl className="settings-facts">
    <div><dt>Approval</dt><dd>{view.policy.remoteApproval?'Ask for approval · active remote run':approvalLabels[view.policy.profileApproval]}</dd></div>
    <div><dt>Tools</dt><dd>{view.policy.toolsEnabled?'Enabled by profile':'Disabled'}{view.policy.toolFilter===null?'': ' · '+view.policy.toolFilter+' entries allowed by profile'}</dd></div>
    <div><dt>Web search</dt><dd>{view.policy.webSearch?'Enabled':'Disabled'}</dd></div>
   </dl>
   <h3>Instruction sources</h3>
   <p className="form-note">Horizon’s permission rules apply to every source. Repository files guide work inside the workspace. Open “Context used” on a reply to see what went into that model call.</p>
   {view.sources.length>0?<ul>{view.sources.map((source,index)=><li key={index}>{source.name} · {source.scope}</li>)}</ul>:<p className="form-note">This chat has no additional instruction sources.</p>}
  </>}
 </SettingsDialog>;
}
