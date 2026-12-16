import {useEffect,useState} from 'react';
import {CircleStop,ClipboardList,Download,Flag,MessageSquare} from 'lucide-react';
import {api} from './api';

type OpenChat=(id:string,anchor?:string)=>void|Promise<void>;
type Goal={id:string;conversationId:string;title:string;objective:string;status:string;runLimit:number;sessionRuns:number;totalRuns:number;tokenBudget?:number;tokensUsed?:number;steps:{at:string;text:string}[];reason?:string;lastRunId?:string;lastRunAt?:string;lastRunStatus?:string;successCriteria?:string[]};
type Run={id:string;conversationId:string;title:string;projectId?:string;mode:string;status:string;phase?:string;active:boolean;approvals:number;question:boolean;plan:boolean;startedAt?:string;finishedAt?:string;anchor?:string;goalId?:string;scheduleId?:string;outputs:{fileId:string;name:string}[]};
const date=(value?:string)=>value?new Date(value).toLocaleString():'';
const label=(value:string)=>({running:'In progress',interrupted:'Interrupted',paused:'Paused',completed:'Completed',cancelled:'Stopped',failed:'Failed',draft:'Draft'}[value]??value);

function useWorkspaceProgress<T>(path:string,key:string){
 const [items,setItems]=useState<T[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let pending=false;
  const refresh=async()=>{
   if(pending||document.hidden)return;
   pending=true;
   try{const result=await api<Record<string,T[]>>(path,{signal:controller.signal});if(!controller.signal.aborted){setItems(result[key]);setError('');}}
   catch(fault){if(!controller.signal.aborted)setError((fault as Error).message);}
   finally{pending=false;if(!controller.signal.aborted)setLoading(false);}
  };
  void refresh();
  const timer=setInterval(()=>void refresh(),5000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[key,path,revision]);
 return {items,loading,error,refresh:()=>setRevision(value=>value+1)};
}

export function GoalsDashboard({onOpen,onError}:{onOpen:OpenChat;onError:(error:string)=>void}){
 const {items,loading,error,refresh}=useWorkspaceProgress<Goal>('/workspace/goals','goals');
 const [state,setState]=useState('all'),[editing,setEditing]=useState<Goal>(),[objective,setObjective]=useState(''),[limit,setLimit]=useState(5),[budget,setBudget]=useState(''),[criteria,setCriteria]=useState(''),[busy,setBusy]=useState(false);
 const visible=items.filter(item=>state==='all'||item.status===state);
 const save=async()=>{
  if(!editing)return;
  setBusy(true);
  try{
   await api('/conversations/'+encodeURIComponent(editing.conversationId)+'/goals/'+encodeURIComponent(editing.id),{method:'PATCH',body:JSON.stringify({
    objective,runLimit:limit,...(budget?{tokenBudget:Number(budget)}:{}),successCriteria:criteria.split(/\r?\n/).map(line=>line.trim()).filter(Boolean),
   })});
   setEditing(undefined);refresh();
  }catch(fault){onError((fault as Error).message);}finally{setBusy(false);}
 };
 return <div className="library-page">
  <div className="page-heading"><div><h1>Goals</h1><p>Track progress, budgets and completed outcomes.</p></div>
   <label>Status <select value={state} onChange={event=>setState(event.target.value)}><option value="all">All goals</option>{['running','paused','completed','draft'].map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label>
  </div>
  {error&&<p role="alert" className="message-error">{error}</p>}
  {loading?<p role="status">Loading goals…</p>:!visible.length&&<div className="library-empty"><Flag size={22}/><h2>No goals in this view</h2></div>}
  <div className="library-grid">{visible.map(item=><article className="project-card workspace-progress-card" key={item.id}>
   <header><span>{label(item.status)}</span><h3>{item.objective}</h3><p>{item.title}</p></header>
   <dl className="settings-facts"><div><dt>Session runs</dt><dd>{item.sessionRuns} / {item.runLimit}</dd></div><div><dt>Total runs</dt><dd>{item.totalRuns}</dd></div>
    {item.tokenBudget!==undefined&&<div><dt>Reported tokens</dt><dd>{item.tokensUsed??'Unknown'} / {item.tokenBudget.toLocaleString()}</dd></div>}
    {item.lastRunId&&<div><dt>Last run</dt><dd>{[item.lastRunStatus&&label(item.lastRunStatus),date(item.lastRunAt)].filter(Boolean).join(' · ')||'Recorded'}</dd></div>}
   </dl>
   {item.reason&&<p>{item.reason}</p>}
   {!!item.successCriteria?.length&&<details><summary>Success criteria</summary><ul>{item.successCriteria.map((step,i)=><li key={i}>{step}</li>)}</ul></details>}
   {!!item.steps.length&&<details><summary>{item.steps.length} progress {item.steps.length===1?'entry':'entries'}</summary><ol>{item.steps.map((step,i)=><li key={i}><time dateTime={step.at}>{date(step.at)}</time> {step.text}</li>)}</ol></details>}
   <div className="button-group"><button className="secondary-button compact" onClick={()=>void onOpen(item.conversationId)}><MessageSquare size={14}/>Open chat</button>
    {['paused','draft'].includes(item.status)&&<button className="secondary-button compact" onClick={()=>{setEditing(item);setObjective(item.objective);setLimit(item.runLimit);setBudget(String(item.tokenBudget??''));setCriteria(item.successCriteria?.join('\n')??'');}}>Edit goal</button>}
   </div>
   {editing?.id===item.id&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void save();}}>
    <label>Objective<textarea required maxLength={20000} value={objective} onChange={event=>setObjective(event.target.value)}/></label>
    <label>Runs per session<input type="number" required min={1} max={25} value={limit} onChange={event=>setLimit(Number(event.target.value))}/></label>
    <label>Token budget<input type="number" required={item.tokenBudget!==undefined} min={1} max={10000000} value={budget} onChange={event=>setBudget(event.target.value)}/></label>
    <label>Success criteria, one per line<textarea value={criteria} onChange={event=>setCriteria(event.target.value)}/></label>
    <div className="button-group"><button className="primary-button compact" disabled={busy}>Save goal</button><button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setEditing(undefined)}>Cancel</button></div>
   </form>}
  </article>)}</div>
 </div>;
}

export function RunsDashboard({onOpen,onView,onError}:{onOpen:OpenChat;onView:(view:string)=>void;onError:(error:string)=>void}){
 const {items,loading,error,refresh}=useWorkspaceProgress<Run>('/workspace/runs','runs');
 const [state,setState]=useState('all'),[stopping,setStopping]=useState<string>();
 const visible=items.filter(item=>state==='all'||(state==='active'?item.active:!item.active));
 const stop=async(id:string)=>{setStopping(id);try{await api('/runs/'+encodeURIComponent(id)+'/cancel',{method:'POST'});refresh();}catch(fault){onError((fault as Error).message);}finally{setStopping(undefined);}};
 return <div className="library-page">
  <div className="page-heading"><div><h1>Workspace runs</h1><p>Follow Work and Code runs across your projects.</p></div>
   <label>Status <select value={state} onChange={event=>setState(event.target.value)}><option value="all">All runs</option><option value="active">Active</option><option value="past">Recent history</option></select></label>
  </div>
  {error&&<p role="alert" className="message-error">{error}</p>}
  {loading?<p role="status">Loading runs…</p>:!visible.length&&<div className="library-empty"><ClipboardList size={22}/><h2>No runs in this view</h2></div>}
  <div className="library-grid">{visible.map(item=><article key={item.id} className="project-card workspace-progress-card">
   <header><span>{item.mode==='code'?'Code':'Work'} · {item.status==='running'&&!item.active?'Disconnected':label(item.status)}</span><h3>{item.title}</h3>
    <p>{item.startedAt&&<time dateTime={item.startedAt}>{date(item.startedAt)}</time>}{item.active&&item.phase?' · '+item.phase.replaceAll('_',' '):''}</p></header>
   {(item.approvals>0||item.question||item.plan)&&<p>{[item.approvals?item.approvals+' pending approval'+(item.approvals===1?'':'s'):'',item.question?'Question to answer':'',item.plan?'Plan to review':''].filter(Boolean).join(' · ')}</p>}
   {!!item.outputs.length&&<ul className="workspace-run-outputs">{item.outputs.map(file=><li key={file.fileId}><a href={'/api/files/'+encodeURIComponent(file.fileId)} download={file.name}><Download size={13}/>{file.name}</a></li>)}</ul>}
   <div className="button-group">
    <button className="secondary-button compact" onClick={()=>void onOpen(item.conversationId,item.active?undefined:item.anchor)}><MessageSquare size={14}/>Open run</button>
    {item.active&&<button className="secondary-button danger compact" disabled={!!stopping} onClick={()=>void stop(item.id)}><CircleStop size={14}/>Stop</button>}
    {item.goalId&&<button className="secondary-button compact" onClick={()=>onView('goals')}>Goals</button>}
    {item.scheduleId&&<button className="secondary-button compact" onClick={()=>onView('automations')}>Schedule</button>}
   </div>
  </article>)}</div>
 </div>;
}
