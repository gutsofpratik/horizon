import {useEffect,useState} from 'react';
import {BookMarked} from 'lucide-react';
import {api} from './api';
import {SettingsDialog} from '../settings/SettingsDialog';

type Reference={id:string;title:string;content:string;conversationId:string;messageId:string;sourceAvailable:boolean;archived?:boolean};
type Source={projectId:string;conversationId:string;messageId:string;content:string};

export function SaveProjectReference({source,onClose}:{source:Source;onClose:()=>void}){
 const [title,setTitle]=useState(source.content.trim().split('\n')[0]?.slice(0,110).replace(/^#+\s*/, '')||'Chat reference');
 const [content,setContent]=useState(source.content.slice(0,20000)),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <SettingsDialog title="Save project reference" onClose={onClose}>
  <form className="settings-edit-form" onSubmit={async event=>{
   event.preventDefault();setBusy(true);setError('');
   try{await api('/projects/'+encodeURIComponent(source.projectId)+'/references',{method:'POST',body:JSON.stringify({title,content,conversationId:source.conversationId,messageId:source.messageId})});onClose();}
   catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
  }}>
   <label>Reference title<input required maxLength={150} value={title} onChange={event=>setTitle(event.target.value)}/></label>
   <label>Saved excerpt<textarea required rows={9} maxLength={20000} value={content} onChange={event=>setContent(event.target.value)}/></label>
   <p className="form-note">Active references can be included in future chats in this project.</p>
   <button className="primary-button compact" disabled={busy||!title.trim()||!content.trim()}>Save reference</button>
   {error&&<p role="alert" className="message-error">{error}</p>}
  </form>
 </SettingsDialog>;
}

export function ProjectReferences({projectId}:{projectId:string}){
 const route='/projects/'+encodeURIComponent(projectId)+'/references';
 const [items,setItems]=useState<Reference[]>([]),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[archive,setArchive]=useState(false);
 const [edit,setEdit]=useState<Reference>(),[busy,setBusy]=useState(false),[detach,setDetach]=useState<string>();
 useEffect(()=>{
  const cancel=new AbortController();
  api<{references:Reference[]}>(route,{signal:cancel.signal}).then(result=>{if(!cancel.signal.aborted)setItems(result.references);})
   .catch(fault=>{if(!cancel.signal.aborted)setError(fault.message);}).finally(()=>{if(!cancel.signal.aborted)setLoaded(true);});
  return()=>cancel.abort();
 },[route]);
 const change=async(item:Reference,method:'PATCH'|'DELETE',payload?:object)=>{
  setBusy(true);setError('');
  try{
   await api(route+'/'+encodeURIComponent(item.id),{method,...(payload?{body:JSON.stringify(payload)}:{})});
   setItems((await api<{references:Reference[]}>(route)).references);setEdit(undefined);setDetach(undefined);
  }catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 const visible=items.filter(item=>!!item.archived===archive);
 return <section className="project-reference-list">
  <div className="button-group"><BookMarked size={16}/><h3>Project references</h3><button className="secondary-button compact" type="button" onClick={()=>setArchive(!archive)}>{archive?'Show active':'Show archived'}</button></div>
  {error&&<p className="message-error" role="alert">{error}</p>}
  {!loaded?<p role="status">Loading references…</p>:!visible.length&&<p className="form-note">{archive?'No archived references.':'Save a response from a project chat to add a reference.'}</p>}
  {visible.map(item=><details key={item.id}><summary>{item.title}</summary>
   <p className="branch-excerpt">{item.content}</p>
   {item.sourceAvailable&&<a href={'/chat/'+encodeURIComponent(item.conversationId)+'?message='+encodeURIComponent(item.messageId)}>Source message</a>}
   {edit?.id===item.id?<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void change(item,'PATCH',{title:edit.title,content:edit.content});}}>
    <label>Title<input required maxLength={150} value={edit.title} onChange={event=>setEdit({...edit,title:event.target.value})}/></label>
    <label>Excerpt<textarea required rows={7} maxLength={20000} value={edit.content} onChange={event=>setEdit({...edit,content:event.target.value})}/></label>
    <div className="button-group"><button className="primary-button compact" disabled={busy}>Save changes</button><button type="button" className="secondary-button compact" onClick={()=>setEdit(undefined)}>Cancel</button></div>
   </form>:<div className="button-group">
    <button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setEdit(item)}>Edit</button>
    <button type="button" className="secondary-button compact" disabled={busy} onClick={()=>void change(item,'PATCH',{archived:!item.archived})}>{item.archived?'Restore':'Archive'}</button>
    {item.archived&&(detach===item.id?<><button type="button" className="secondary-button compact danger" disabled={busy} onClick={()=>void change(item,'DELETE')}>Detach reference</button><button type="button" className="secondary-button compact" onClick={()=>setDetach(undefined)}>Cancel</button></>:<button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setDetach(item.id)}>Detach…</button>)}
   </div>}
  </details>)}
 </section>;
}
