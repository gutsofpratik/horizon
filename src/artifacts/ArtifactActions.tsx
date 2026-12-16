import {useId,useState} from 'react';
import {Copy,Pencil} from 'lucide-react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';

export function ArtifactActions({artifact,version,onSaved}:{artifact:any;version?:number;onSaved?:(value:any,duplicate:boolean)=>void}){
 const [mode,setMode]=useState<'rename'|'duplicate'>();
 const [name,setName]=useState('');
 const [revision,setRevision]=useState<number>(artifact.version);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const inputId=useId();
 if(artifact.isDraft||artifact.incognito)return null;
 const versions=artifact.versions?.length?artifact.versions:[{number:artifact.version,source:artifact.source}];
 const selection=versions.find((item:any)=>item.number===revision);
 const begin=(next:'rename'|'duplicate')=>{
  setRevision(version??artifact.version);
  setName(next==='duplicate'?artifact.title.slice(0,193)+' (copy)':artifact.title);
  setError('');
  setMode(next);
 };
 const submit=async()=>{
  if(!name.trim()||busy||!mode)return;
  setBusy(true);
  try{
   const copy=mode==='duplicate';
   const result=await api('/artifacts/'+encodeURIComponent(artifact.id)+(copy?'/duplicate':'/title'),{
    method:copy?'POST':'PATCH',body:JSON.stringify({title:name.trim(),...(copy?{version:revision}:{})})
   });
   onSaved?.(result,copy);
   window.dispatchEvent(new CustomEvent('horizon:artifact-library-change',{detail:{artifact:result,duplicate:copy}}));
   setMode(undefined);
  }catch(fault){setError((fault as Error).message);}
  finally{setBusy(false);}
 };
 return <>
  <button type="button" className="icon-button" aria-label={'Rename '+artifact.title} title="Rename" onClick={()=>begin('rename')}><Pencil size={14}/></button>
  <button type="button" className="icon-button" aria-label={'Duplicate '+artifact.title} title="Duplicate" onClick={()=>begin('duplicate')}><Copy size={14}/></button>
  {mode&&<SettingsDialog title={mode==='rename'?'Rename artifact':'Duplicate artifact'} onClose={()=>{if(!busy)setMode(undefined);}}>
   <form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void submit();}}>
    <label htmlFor={inputId}>Title<input id={inputId} required autoFocus maxLength={200} value={name} onChange={event=>setName(event.target.value)}/></label>
    {mode==='duplicate'&&<>
     <label>Source revision<select value={revision} onChange={event=>setRevision(Number(event.target.value))}>{versions.map((item:any)=><option value={item.number} key={item.number}>Version {item.number}</option>)}</select></label>
     {selection&&<details open><summary>Source preview</summary><pre className="artifact-duplicate-source">{String(selection.source??'').slice(0,2400)}</pre></details>}
    </>}
    {error&&<p role="alert" className="message-error">{error}</p>}
    <div className="dialog-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>setMode(undefined)}>Cancel</button><button className="primary-button" disabled={busy||!name.trim()||mode==='duplicate'&&!selection}>{busy?'Saving…':mode==='rename'?'Rename':'Duplicate'}</button></div>
   </form>
  </SettingsDialog>}
 </>;
}
