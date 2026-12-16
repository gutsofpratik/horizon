import {useState} from 'react';
import {api} from './api';

interface Task {id:string;title:string;status:string;memberId:string;dependsOn?:string[];startedAt?:string;blocking?:{id:string;title:string;reason:string}[]}
export function TeamAssignment({team,task,tasks,onSaved}:{team:{id:string;status:string;members:{id:string;name:string}[]};task:Task;tasks:Task[];onSaved:()=>Promise<unknown>}){
 const [editing,setEditing]=useState(false),[member,setMember]=useState(task.memberId),[dependencies,setDependencies]=useState(task.dependsOn??[]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const linked=tasks.filter(item=>task.dependsOn?.includes(item.id));
 const locked=team.status==='running'||tasks.some(item=>['dispatching','running'].includes(item.status));
 const editable=!task.startedAt&&['pending','blocked'].includes(task.status);
 if(!editable&&!linked.length&&!task.blocking?.length)return null;
 return <details className="team-assignment-details"><summary>Dependencies and assignment</summary>
  {linked.length>0&&<ul>{linked.map(item=><li key={item.id}>{item.title} · {item.status}</li>)}</ul>}
  {task.blocking?.map(item=><p className="form-note" key={item.id}>{item.reason} · {item.title}</p>)}
  {editable&&(locked?<p className="form-note">Pause the team before editing assignments.</p>:!editing?<button type="button" className="secondary-button compact" onClick={()=>{setMember(task.memberId);setDependencies(task.dependsOn??[]);setEditing(true);}}>Edit assignment</button>:<form className="settings-edit-form" onSubmit={async event=>{
   event.preventDefault();setError('');setBusy(true);
   try{
    await api('/teams/'+encodeURIComponent(team.id)+'/tasks/'+encodeURIComponent(task.id),{method:'PATCH',body:JSON.stringify({memberId:member,dependsOn:dependencies})});
    await onSaved();setEditing(false);
   }catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
  }}>
   <label>Team member<select value={member} onChange={event=>setMember(event.target.value)}>{team.members.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
   {tasks.length>1&&<fieldset><legend>Wait for tasks</legend>{tasks.filter(item=>item.id!==task.id).map(item=><label className="checkbox-label" key={item.id}><input type="checkbox" checked={dependencies.includes(item.id)} disabled={dependencies.length>=30&&!dependencies.includes(item.id)} onChange={event=>setDependencies(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))}/>{item.title}</label>)}</fieldset>}
   {error&&<p className="message-error" role="alert">{error}</p>}
   <div className="button-group"><button className="primary-button compact" disabled={busy}>Save assignment</button><button type="button" className="secondary-button compact" onClick={()=>setEditing(false)}>Cancel</button></div>
  </form>)}
 </details>;
}
