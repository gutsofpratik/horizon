import {useEffect,useState} from 'react';
import {Bookmark,Plus,Search,Trash2} from 'lucide-react';
import {api} from './api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface Draft {id?:string;title:string;text:string;description:string;projectId?:string|null}
interface SavedPrompt extends Draft {id:string}

export function PromptLibrary({projectId,initialText,saveOnly=false,onInsert,onClose}:{projectId?:string;initialText:string;saveOnly?:boolean;onInsert:(text:string)=>void;onClose:()=>void}){
 const makeDraft=():Draft=>({title:'',text:initialText,description:'',projectId:null});
 const [prompts,setPrompts]=useState<SavedPrompt[]>([]);
 const [query,setQuery]=useState(''),[draft,setDraft]=useState<Draft|undefined>(saveOnly?makeDraft():undefined);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const visible=prompts.filter(item=>(item.title+' '+item.description+' '+item.text).toLowerCase().includes(query.trim().toLowerCase()));
 const refresh=()=>api<{prompts:SavedPrompt[]}>('/prompt-library'+(projectId?'?projectId='+encodeURIComponent(projectId):''));
 useEffect(()=>{
  if(saveOnly)return;
  let active=true;
  refresh().then(value=>{if(active)setPrompts(value.prompts);}).catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[projectId,saveOnly]);
 const submit=async()=>{
  if(!draft||busy)return;
  setBusy(true);setError('');
  try{
   const saved=await api<SavedPrompt>('/prompt-library',{method:'PUT',body:JSON.stringify({id:draft.id,title:draft.title,text:draft.text,description:draft.description,projectId:draft.projectId})});
   if(saveOnly){onClose();return;}
   setPrompts(previous=>[saved,...previous.filter(item=>item.id!==saved.id)]);
   setDraft(undefined);
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 const remove=async(id:string)=>{
  setBusy(true);setError('');
  try{await api('/prompt-library/'+encodeURIComponent(id),{method:'DELETE'});setPrompts(previous=>previous.filter(item=>item.id!==id));}
  catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 return <SettingsDialog title={saveOnly?'Save message as prompt':'Prompt library'} onClose={()=>{if(!busy)onClose();}}>
  {error&&<p role="alert" className="message-error">{error}</p>}
  {draft?<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void submit();}}>
   <label>Name<input autoFocus required maxLength={120} value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
   <label>Description<textarea rows={2} maxLength={500} value={draft.description} onChange={event=>setDraft({...draft,description:event.target.value})}/></label>
   <label>Prompt<textarea required rows={6} maxLength={200000} value={draft.text} onChange={event=>setDraft({...draft,text:event.target.value})}/></label>
   {projectId&&<label className="checkbox-label"><input type="checkbox" checked={draft.projectId===projectId} onChange={event=>setDraft({...draft,projectId:event.target.checked?projectId:null})}/>Keep this prompt in this project</label>}
   <div className="dialog-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>saveOnly?onClose():setDraft(undefined)}>Cancel</button><button className="primary-button" disabled={busy||!draft.title.trim()||!draft.text.trim()}>{busy?'Saving…':'Save prompt'}</button></div>
  </form>:<>
   <label className="settings-search"><Search size={15}/><input autoFocus aria-label="Search saved prompts" placeholder="Search prompts" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <button type="button" className="secondary-button compact" onClick={()=>setDraft(makeDraft())}><Plus size={15}/>{initialText.trim()?'Save current draft':'New prompt'}</button>
   <ul className="prompt-library-list">{visible.map(item=><li key={item.id}>
    <div><strong>{item.title}</strong><small>{item.description||item.text.slice(0,140)}</small>{item.projectId&&<small>This project</small>}</div>
    <div className="button-group">
     <button type="button" className="secondary-button compact" onClick={()=>{onInsert(item.text);onClose();}}><Bookmark size={14}/>Insert</button>
     <button type="button" className="secondary-button compact" onClick={()=>setDraft(item)}>Edit</button>
     <button type="button" className="icon-button" aria-label={'Delete '+item.title} disabled={busy} onClick={()=>void remove(item.id)}><Trash2 size={14}/></button>
    </div>
   </li>)}</ul>
   {!visible.length&&<p className="form-note">{prompts.length?'No prompts match your search.':'No saved prompts yet.'}</p>}
  </>}
 </SettingsDialog>;
}
