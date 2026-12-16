import {useEffect,useState} from 'react';
import {LayoutTemplate} from 'lucide-react';
import {api} from './api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface Member {name:string;role:string;backendId:string;providerId:string;model:string;approvalMode:string;toolNames?:string[]}
interface Template {id:string;name:string;configuration:{name:string;projectId?:string;members:Member[];maxConcurrency:number}}
const approvals:Record<string,string>={ask:'Ask for approval',auto:'Approve permitted operations',full:'Full access'};
export function TeamTemplates({team,projects,onCreated}:{team?:{id:string;name:string};projects:{id:string;name:string}[];onCreated:(id:string)=>void|Promise<void>}){
 const [open,setOpen]=useState(false),[templates,setTemplates]=useState<Template[]>([]),[chosen,setChosen]=useState<Template>(),[createName,setCreateName]=useState(''),[saveName,setSaveName]=useState(''),[project,setProject]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const load=async(signal?:AbortSignal)=>{const result=await api<{templates:Template[]}>('/team-templates',{signal});if(!signal?.aborted)setTemplates(result.templates);};
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();setLoaded(false);
  void load(controller.signal).catch(fault=>{if(!controller.signal.aborted)setError(fault.message);}).finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
  return ()=>controller.abort();
 },[open]);
 const action=async(fn:()=>Promise<void>)=>{
  setError('');setBusy(true);
  try{await fn();}catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 const openTemplate=(item:Template)=>{
  setChosen(item);setCreateName(item.configuration.name);
  setProject(projects.some(project=>project.id===item.configuration.projectId)?item.configuration.projectId!:'');
 };
 return <>
  <button type="button" className="secondary-button compact" onClick={()=>{setOpen(true);setSaveName(team?.name??'');setChosen(undefined);setError('');}}><LayoutTemplate size={15}/>Templates</button>
  {open&&<SettingsDialog title="Team templates" onClose={()=>setOpen(false)}>
   {team&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void action(async()=>{
    const item=await api<Template>('/teams/'+encodeURIComponent(team.id)+'/template',{method:'POST',body:JSON.stringify({name:saveName})});await load();openTemplate(item);
   });}}>
    <label>Save {team.name} as a template<input required maxLength={150} value={saveName} onChange={event=>setSaveName(event.target.value)}/></label>
    <button className="secondary-button compact" disabled={busy||!saveName.trim()}>Save template</button>
   </form>}
   {error&&<p className="message-error" role="alert">{error}</p>}
   {!loaded?<p role="status">Loading templates…</p>:!templates.length&&<p className="form-note">No team templates saved.</p>}
   {templates.length>0&&<label>Template<select value={chosen?.id??''} onChange={event=>{const item=templates.find(item=>item.id===event.target.value);if(item)openTemplate(item);else setChosen(undefined);}}>
    <option value="">Choose a template</option>{templates.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
   </select></label>}
   {chosen&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void action(async()=>{
    const result=await api<{id:string}>('/team-templates/'+encodeURIComponent(chosen.id)+'/create',{method:'POST',body:JSON.stringify({name:createName,projectId:project||null})});
    await onCreated(result.id);setOpen(false);
   });}}>
    <label>New team name<input required maxLength={150} value={createName} onChange={event=>setCreateName(event.target.value)}/></label>
    <label>Workspace<select value={project} onChange={event=>setProject(event.target.value)}>
     <option value="">No project</option>{projects.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
    </select></label>
    {chosen.configuration.projectId&&!projects.some(item=>item.id===chosen.configuration.projectId)&&<p className="form-note">The original project is unavailable. Choose a workspace for the new team.</p>}
    <p className="form-note">Up to {chosen.configuration.maxConcurrency} concurrent assignments.</p>
    <ul>{chosen.configuration.members.map((member,i)=><li key={i}>
     <strong>{member.name} · {member.role==='leader'?'Lead':'Member'}</strong>
     <p>{member.model} · {member.backendId} · {approvals[member.approvalMode]}</p>
     {member.toolNames&&<details><summary>{member.toolNames.length} permitted tools</summary><p>{member.toolNames.join(', ')}</p></details>}
    </li>)}</ul>
    <div className="button-group">
     <button className="primary-button compact" disabled={busy||!createName.trim()}>Create draft team</button>
     <button type="button" className="secondary-button compact" disabled={busy} onClick={()=>void action(async()=>{await api('/team-templates/'+encodeURIComponent(chosen.id),{method:'DELETE'});setChosen(undefined);await load();})}>Remove template</button>
    </div>
   </form>}
  </SettingsDialog>}
 </>;
}
