import {useEffect,useState} from 'react';
import {RotateCcw,Trash2} from 'lucide-react';

import {api} from './api';

interface Trashed {id:string;title:string;projectId?:string;archived:boolean;trashedAt:string;expiresAt:string}
export function ConversationTrash({projects,onChange,onError}:{projects:{id:string;name:string}[];onChange:()=>void;onError:(message:string)=>void}){
 const [data,setData]=useState<{retentionDays:number;chats:Trashed[]}>();
 const [busy,setBusy]=useState(false),[deleting,setDeleting]=useState<string>();
 const load=()=>api<{retentionDays:number;chats:Trashed[]}>('/conversation-trash');
 useEffect(()=>{
  let active=true;
  load().then(result=>{if(active)setData(result);}).catch(error=>{if(active)onError(error.message);});
  return ()=>{active=false;};
 },[]);
 const change=async(chat:Trashed,permanent:boolean)=>{
  setBusy(true);
  try{
   await api('/conversation-trash/'+encodeURIComponent(chat.id)+(permanent?'':'/restore'),{
    method:permanent?'DELETE':'POST',...(permanent?{body:JSON.stringify({confirm:true})}:{}),
   });
   setDeleting(undefined);
   setData(await load());onChange();
  }catch(error){onError((error as Error).message);}
  finally{setBusy(false);}
 };
 return <div className="library-page"><div className="page-heading"><div><h1>Trash</h1><p>Saved chats are kept here for {data?.retentionDays??30} days. Workspace files and artifacts stay in the library.</p></div></div>
  {!data?<p role="status">Loading Trash…</p>:data.chats.length===0?<div className="library-empty"><Trash2 size={32}/><h2>Trash is empty</h2></div>:<div className="library-grid">
   {data.chats.map(chat=><article key={chat.id} className="project-card trashed-chat"><div className="card-main"><h3>{chat.title||'New conversation'}</h3><p>{projects.find(project=>project.id===chat.projectId)?.name??(chat.projectId?'Original project unavailable':chat.archived?'Archived chat':'Saved chat')}</p><p>Expires {new Date(chat.expiresAt).toLocaleDateString()}</p></div>
    {deleting===chat.id?<div className="card-footer"><p>Permanently delete the chat history? Associated files and artifacts will remain.</p><button type="button" disabled={busy} onClick={()=>setDeleting(undefined)}>Cancel</button><button className="danger" type="button" disabled={busy} onClick={()=>void change(chat,true)}>Delete permanently</button></div>:<div className="card-footer">
     <button type="button" disabled={busy} onClick={()=>void change(chat,false)}><RotateCcw size={14}/> Restore</button><button type="button" disabled={busy} onClick={()=>setDeleting(chat.id)}><Trash2 size={14}/> Delete permanently</button>
    </div>}
   </article>)}
  </div>}
 </div>;
}
