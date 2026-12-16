import {useEffect,useState} from 'react';
import {api} from '../app/api';
import {ChoiceSelect} from './ChoiceSelect';

interface Decision {id:string;runId:string;conversationId:string;conversationTitle?:string;name:string;status:string;createdAt:string;resolvedAt?:string;messageId?:string;arguments:unknown}
export function ApprovalHistory({onOpenConversation}:{onOpenConversation?:(id:string,anchor?:string)=>void}){
 const [tool,setTool]=useState(''),[conversation,setConversation]=useState(''),[status,setStatus]=useState(''),[from,setFrom]=useState('');
 const [items,setItems]=useState<Decision[]>(),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  const query=new URLSearchParams();
  if(tool.trim())query.set('tool',tool.trim());
  if(conversation)query.set('conversationId',conversation);
  if(status)query.set('status',status);
  if(from)query.set('from',from);
  const timer=setTimeout(()=>{
   setError('');
   api<{decisions:Decision[]}>('/approval-history?'+query).then(value=>{if(active)setItems(value.decisions);})
    .catch(error=>{if(active){setItems([]);setError(error.message);}});
  },150);
  return ()=>{active=false;clearTimeout(timer);};
 },[tool,conversation,status,from]);
 return <section aria-label="Tool approval history">
  <h3>Approval history</h3>
  <div className="conversation-search-filters">
   <label>Tool<input placeholder="Tool name" value={tool} onChange={event=>setTool(event.target.value)}/></label>
   <label>Decision<ChoiceSelect aria-label="Decision filter" value={status} onChange={(event:any)=>setStatus(event.target.value)}><option value="">All decisions</option><option value="approved">Approved</option><option value="denied">Denied</option><option value="cancelled">Cancelled</option></ChoiceSelect></label>
   <label>From (UTC)<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
  </div>
  <p className="form-note">These entries record approval decisions. See the linked chat for the action’s result.</p>
  {conversation&&<button type="button" className="secondary-button compact" onClick={()=>setConversation('')}>Show all conversations</button>}
  {error&&<p role="alert" className="message-error">{error}</p>}
  {!items&&<p role="status">Loading history…</p>}
  {!error&&items?.length===0&&<p className="form-note">No approval decisions match these filters.</p>}
  {items?.map(item=><article className="database-backup" key={item.id}>
   <strong>{item.name.replaceAll('_',' ')} · {item.status}</strong>
   <p className="form-note">{new Date(item.resolvedAt??item.createdAt).toLocaleString()} · {item.conversationTitle??'Conversation unavailable'}</p>
   <details><summary>Action details</summary><pre className="artifact-duplicate-source">{JSON.stringify(item.arguments,null,2)}</pre></details>
   {item.conversationTitle&&<div className="button-group"><button type="button" className="secondary-button compact" onClick={()=>setConversation(item.conversationId)}>Filter to this chat</button>{onOpenConversation&&<button type="button" className="secondary-button compact" onClick={()=>onOpenConversation(item.conversationId,item.messageId)}>Open run in chat</button>}</div>}
  </article>)}
 </section>;
}
