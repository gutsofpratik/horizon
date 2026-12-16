import {useEffect,useState} from 'react';
import {Bookmark,ExternalLink,Pencil,Trash2} from 'lucide-react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';

type Entry={id:string;title:string;url:string};
export function BrowserBookmarks({current,onOpen}:{current?:{title:string;url:string};onOpen:(item:Entry)=>void}){
 const [open,setOpen]=useState(false),[items,setItems]=useState<Entry[]>([]),[query,setQuery]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const [edit,setEdit]=useState<Entry>(),[clearing,setClearing]=useState(false);
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();setLoaded(false);setError('');
  api<{bookmarks:Entry[]}>('/browser-bookmarks',{signal:controller.signal}).then(result=>{
   if(!controller.signal.aborted)setItems(result.bookmarks);
  }).catch(fault=>{if(!controller.signal.aborted)setError(fault.message);}).finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
  return()=>controller.abort();
 },[open]);
 const update=async(action:()=>Promise<void>)=>{
  setBusy(true);setError('');
  try{await action();setItems((await api<{bookmarks:Entry[]}>('/browser-bookmarks')).bookmarks);}
  catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 const choices=items.filter(item=>(item.title+' '+item.url).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 const save=async()=>{
  if(!edit)return;
  await api('/browser-bookmarks'+(edit.id?'/'+encodeURIComponent(edit.id):''),{method:edit.id?'PATCH':'POST',body:JSON.stringify({title:edit.title,url:edit.url})});setEdit(undefined);
 };
 return <>
  <button type="button" className="icon-button" aria-label="Browser bookmarks" title="Bookmarks" onClick={()=>{setQuery('');setEdit(undefined);setClearing(false);setOpen(true);}}><Bookmark size={16}/></button>
  {open&&<SettingsDialog title="Browser bookmarks" onClose={()=>setOpen(false)}>
   <div className="button-group">
    <input aria-label="Search bookmarks" placeholder="Search title or URL" value={query} onChange={event=>setQuery(event.target.value)}/>
    {current&&/^https?:\/\//i.test(current.url)&&<button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setEdit(items.find(item=>item.url===current.url)??{id:'',title:current.title.slice(0,200)||current.url.slice(0,200),url:current.url})}>Bookmark this page</button>}
   </div>
   {error&&<p className="message-error" role="alert">{error}</p>}
   {edit&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void update(save);}}>
    <label>Title<input required maxLength={200} value={edit.title} onChange={event=>setEdit({...edit,title:event.target.value})}/></label>
    <label>URL<input required type="url" maxLength={2048} value={edit.url} onChange={event=>setEdit({...edit,url:event.target.value})}/></label>
    <div className="button-group"><button className="primary-button compact" disabled={busy}>Save bookmark</button><button className="secondary-button compact" type="button" disabled={busy} onClick={()=>setEdit(undefined)}>Cancel</button></div>
   </form>}
   <div className="bookmark-list">{choices.map(item=><article className="bookmark-row" key={item.id}>
    <button className="bookmark-page" type="button" onClick={()=>{setOpen(false);onOpen(item);}}><ExternalLink size={14}/><span><strong>{item.title}</strong><small>{item.url}</small></span></button>
    <button type="button" className="icon-button" disabled={busy} aria-label={'Edit '+item.title} onClick={()=>setEdit(item)}><Pencil size={15}/></button>
    <button type="button" className="icon-button" disabled={busy} aria-label={'Remove '+item.title} onClick={()=>void update(async()=>{await api('/browser-bookmarks/'+encodeURIComponent(item.id),{method:'DELETE'});if(edit?.id===item.id)setEdit(undefined);})}><Trash2 size={15}/></button>
   </article>)}</div>
   {!loaded?<p role="status">Loading bookmarks…</p>:choices.length===0&&<p className="form-note">{items.length?'No matching bookmarks.':'No saved bookmarks.'}</p>}
   {!!items.length&&(clearing?<div className="button-group"><button type="button" className="secondary-button compact danger" disabled={busy} onClick={()=>void update(async()=>{await api('/browser-bookmarks',{method:'DELETE',body:JSON.stringify({confirm:true})});setClearing(false);setEdit(undefined);})}>Remove all {items.length} bookmarks</button><button type="button" className="secondary-button compact" onClick={()=>setClearing(false)}>Cancel</button></div>:<button type="button" className="secondary-button compact" onClick={()=>setClearing(true)}>Clear bookmarks…</button>)}
  </SettingsDialog>}
 </>;
}
