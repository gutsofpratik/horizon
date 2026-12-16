import {useEffect,useState} from 'react';
import {Plus,Pencil,Trash2,Search} from 'lucide-react';
import {api,save,remove} from '../app/api';
import {ChoiceSelect} from './ChoiceSelect';
import {SettingsDialog} from './SettingsDialog';

interface MemoryItem {id:string;text:string;projectId?:string|null;sourceConversation?:string}
interface Draft {id?:string;text:string;projectId?:string|null}
interface Project {id:string;name:string}

const namedSources:Record<string,string>={onboarding:'Initial profile setup','onboarding-import':'Imported during setup'};
export function MemorySettings({settings,update,onError,projects=[],onOpenConversation}:any){
 const [items,setItems]=useState<MemoryItem[]>([]),[query,setQuery]=useState(''),[scope,setScope]=useState('all');
 const [conversations,setConversations]=useState<Map<string,string>>(new Map());
 const [editing,setEditing]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[failure,setFailure]=useState('');
 const refresh=()=>api<MemoryItem[]>('/entities/memories').then(setItems).catch(error=>onError(error.message));
 useEffect(()=>{
  void refresh();
  let active=true;
  api<{id:string;title:string}[]>('/entities/conversations?summary=true').then(values=>{if(active)setConversations(new Map(values.map(value=>[value.id,value.title])));}).catch(()=>{});
  const timer=setInterval(refresh,5000);
  return ()=>{active=false;clearInterval(timer);};
 },[]);
 const visible=items.filter(item=>item.text.toLowerCase().includes(query.trim().toLowerCase())&&(scope==='all'||(scope==='profile'?!item.projectId:item.projectId===scope)));
 const beginEdit=(draft:Draft)=>{setFailure('');setEditing(draft);};
 return <section>
  <div className="memory-toolbar"><h3>Saved memories</h3><button className="primary-button" onClick={()=>beginEdit({text:'',projectId:scope==='all'||scope==='profile'?null:scope})}><Plus size={15}/>Add memory</button></div>
  <label className="checkbox-label"><input type="checkbox" checked={settings.memoryEnabled!==false} onChange={event=>update({memoryEnabled:event.target.checked})}/>Use memories in conversations</label>
  <div className="library-filters"><label className="settings-search memory-search"><Search size={15}/><input aria-label="Search memories" placeholder="Search saved memories" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <ChoiceSelect aria-label="Memory scope filter" value={scope} onChange={(event:any)=>setScope(event.target.value)}>
    <option value="all">All scopes</option><option value="profile">Profile-wide</option>
    {projects.map((project:Project)=><option key={project.id} value={project.id}>{project.name}</option>)}
   </ChoiceSelect>
  </div>
  <div className="memory-list">{visible.map(item=>{
   const project=item.projectId?projects.find((entry:Project)=>entry.id===item.projectId):undefined;
   const source=item.sourceConversation,chat=source&&conversations.get(source);
   return <div className="memory-item" key={item.id}>
    <div><p>{item.text}</p><small>{project?.name??(item.projectId?'Unavailable project':'Profile-wide')}</small>
    <small>{chat&&onOpenConversation?<button type="button" className="memory-source-link" onClick={()=>onOpenConversation(source)}>Source chat: {chat}</button>:source?'Source: '+(namedSources[source]??'Saved chat unavailable'):'Source unavailable'}</small></div>
    <button className="icon-button" aria-label="Edit memory" onClick={()=>beginEdit(item)}><Pencil size={14}/></button>
    <button className="icon-button" aria-label="Delete memory" onClick={async()=>{try{await remove('memories',item.id);await refresh();}catch(error){onError((error as Error).message);}}}><Trash2 size={14}/></button>
   </div>;
  })}{!visible.length&&<p className="form-note">{items.length?'No memories match these filters.':'No saved memories yet.'}</p>}</div>
  {editing&&<SettingsDialog title={editing.id?'Edit memory':'Add memory'} onClose={()=>{if(!busy)setEditing(null);}}>
   <form className="settings-edit-form" onSubmit={async event=>{
    event.preventDefault();
    if(busy||!editing.text.trim())return;
    setBusy(true);setFailure('');
    try{
     await save('memories',{id:editing.id,text:editing.text.trim(),projectId:editing.projectId||null});
     setEditing(null);
     await refresh();
    }catch(error){setFailure((error as Error).message);}
    finally{setBusy(false);}
   }}>
    <label>What should Horizon remember?<textarea autoFocus rows={5} maxLength={10000} value={editing.text} onChange={event=>setEditing({...editing,text:event.target.value})}/></label>
    <label>Scope<ChoiceSelect aria-label="Saved memory scope" value={editing.projectId??''} onChange={(event:any)=>setEditing({...editing,projectId:event.target.value||null})}>
     <option value="">Profile-wide</option>
     {editing.projectId&&!projects.some((project:Project)=>project.id===editing.projectId)&&<option value={editing.projectId} disabled>Unavailable project</option>}
     {projects.map((project:Project)=><option key={project.id} value={project.id}>{project.name}</option>)}
    </ChoiceSelect></label>
    {failure&&<p className="message-error" role="alert">{failure}</p>}
    <button className="primary-button" disabled={busy||!editing.text.trim()}>{busy?'Saving…':'Save memory'}</button>
   </form>
  </SettingsDialog>}
 </section>;
}
