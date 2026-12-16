import {useEffect,useState} from 'react';
import {api} from '../app/api';

interface Revision {id:string;version:string;name:string;updatedAt:string;manifest:{path:string;bytes:number}[]}
interface Difference {previous:string;current:string;changes:{path:string;state:string}[];version:string}
export function SkillHistory({skill,onRestore}:{skill:{id:string;version:string};onRestore:(next:any)=>void|Promise<void>}){
 const route='/skills/'+encodeURIComponent(skill.id)+'/revisions';
 const [rows,setRows]=useState<Revision[]>([]),[selected,setSelected]=useState(''),[comparison,setComparison]=useState<Difference>(),[loading,setLoading]=useState(true),[error,setError]=useState(''),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const cancel=new AbortController();setLoading(true);
  api<{revisions:Revision[]}>(route,{signal:cancel.signal}).then(result=>{if(!cancel.signal.aborted)setRows(result.revisions);})
   .catch(fault=>{if(!cancel.signal.aborted)setError(fault.message);}).finally(()=>{if(!cancel.signal.aborted)setLoading(false);});
  return()=>cancel.abort();
 },[route,skill.version]);
 useEffect(()=>{
  setConfirm(false);setComparison(undefined);
  if(!selected)return;
  const cancel=new AbortController();setError('');
  api<Difference>(route+'/'+encodeURIComponent(selected),{signal:cancel.signal}).then(result=>{if(!cancel.signal.aborted)setComparison(result);})
   .catch(fault=>{if(!cancel.signal.aborted)setError(fault.message);});
  return()=>cancel.abort();
 },[route,selected,skill.version]);
 const restore=async()=>{
  if(!comparison||!confirm)return;
  setBusy(true);setError('');
  try{
   const next=await api(route+'/'+encodeURIComponent(selected)+'/restore',{method:'POST',body:JSON.stringify({expected_version:comparison.version})});
   setSelected('');setConfirm(false);await onRestore(next);
  }catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 return <section className="settings-edit-form" aria-label="Skill revision history">
  {error&&<p role="alert" className="message-error">{error}</p>}
  {loading?<p role="status">Loading revisions…</p>:!rows.length?<p className="form-note">Earlier versions appear after you edit this skill.</p>:<label>Saved revision<select value={selected} onChange={event=>setSelected(event.target.value)}>
   <option value="">Choose a revision</option>{rows.map(row=><option key={row.id} value={row.id}>{new Date(row.updatedAt).toLocaleString()} · {row.name} · {row.manifest.length} files</option>)}
  </select></label>}
  {comparison&&<>
   {comparison.changes.length>0&&<ul>{comparison.changes.map(item=><li key={item.path}><code>{item.path}</code> · {item.state}</li>)}</ul>}
   <div className="branch-comparison"><section className="branch-comparison-column"><strong>Saved instructions</strong><pre className="artifact-duplicate-source">{comparison.previous}</pre></section><section className="branch-comparison-column"><strong>Current instructions</strong><pre className="artifact-duplicate-source">{comparison.current}</pre></section></div>
   {confirm?<div className="button-group"><button type="button" className="primary-button compact" disabled={busy} onClick={()=>void restore()}>Restore as new revision</button><button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button></div>:<button type="button" className="secondary-button compact" onClick={()=>setConfirm(true)}>Restore this version…</button>}
  </>}
 </section>;
}
