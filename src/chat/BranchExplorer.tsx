import {useEffect,useState} from 'react';
import {GitBranch} from 'lucide-react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface Row {id:string;role:string;text:string;at?:string}
interface Branch {head:string;name:string;at?:string;fork?:Row;current:boolean}
interface Comparison {shared:Row|null;left:Row[];right:Row[];leftCount:number;rightCount:number}
const when=(value?:string)=>value?new Date(value).toLocaleString():'';
const caption=(branch:Branch)=>branch.name+(branch.current?' · Active':'');
export function BranchExplorer({chat,onClose,onSwitch}:{chat:string;onClose:()=>void;onSwitch:(head:string)=>Promise<void>}){
 const route='/conversations/'+encodeURIComponent(chat)+'/branches';
 const [branches,setBranches]=useState<Branch[]>([]),[left,setLeft]=useState(''),[right,setRight]=useState(''),[details,setDetails]=useState<Comparison>(),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  api<{branches:Branch[]}>(route,{signal:controller.signal}).then(result=>{
   if(controller.signal.aborted)return;
   setBranches(result.branches);const first=result.branches.find(branch=>branch.current)??result.branches[0];setLeft(first?.head??'');setRight(result.branches.find(branch=>branch.head!==first?.head)?.head??'');
  }).catch(fault=>{if(!controller.signal.aborted)setError(fault.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[route]);
 useEffect(()=>{
  setDetails(undefined);
  if(!left||!right||left===right)return;
  const controller=new AbortController();setError('');
  api<Comparison>(route+'/compare?'+new URLSearchParams({left,right}),{signal:controller.signal}).then(result=>{
   if(!controller.signal.aborted)setDetails(result);
  }).catch(fault=>{if(!controller.signal.aborted)setError(fault.message);});
  return()=>controller.abort();
 },[route,left,right]);
 const activate=async(head:string)=>{
  setBusy(true);setError('');
  try{await api(route+'/activate',{method:'POST',body:JSON.stringify({head})});await onSwitch(head);onClose();}
  catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 const view=(head:string,setHead:(id:string)=>void,side:'Left'|'Right',messages?:Row[],count?:number)=>{
  const selected=branches.find(branch=>branch.head===head);
  return <section className="branch-comparison-column">
   <label>{side} branch<select value={head} onChange={event=>setHead(event.target.value)}>
    <option value="">Choose a branch</option>{branches.map(branch=><option value={branch.head} key={branch.head}>{caption(branch)}</option>)}
   </select></label>
   {selected&&<><p className="form-note">{when(selected.at)}</p>
    {selected.fork&&<details><summary>Fork message</summary><p className="branch-excerpt">{selected.fork.text}</p></details>}
    <button type="button" className="secondary-button compact" disabled={busy||selected.current} onClick={()=>void activate(selected.head)}>{selected.current?'Active branch':'Switch to this branch'}</button>
   </>}
   {messages&&<ol className="branch-transcript">{messages.map(row=><li key={row.id}><strong>{row.role==='user'?'You':'Horizon'}</strong><p className="branch-excerpt">{row.text}</p></li>)}</ol>}
   {messages?.length===0&&<p className="form-note">No separate turns after the fork.</p>}
   {messages&&count!==undefined&&count>messages.length&&<p className="form-note">Showing the first {messages.length} of {count} turns.</p>}
  </section>;
 };
 return <SettingsDialog title="Conversation branches" onClose={onClose}>
  {loading&&<p role="status">Loading branches…</p>}{error&&<p className="message-error" role="alert">{error}</p>}
  {!loading&&!branches.length&&<p className="form-note">No messages have been saved yet.</p>}
  {!loading&&branches.length===1&&<p className="form-note">Editing a message or retrying a response can create a branch.</p>}
  {details&&<details className="branch-shared"><summary><GitBranch size={14}/>{details.shared?'Last shared message':'These branches begin with separate messages'}</summary>{details.shared&&<p className="branch-excerpt">{details.shared.text}</p>}</details>}
  {!!branches.length&&<div className="branch-comparison">{view(left,setLeft,'Left',details?.left,details?.leftCount)}{view(right,setRight,'Right',details?.right,details?.rightCount)}</div>}
 </SettingsDialog>;
}
