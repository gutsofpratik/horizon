import {useEffect,useState} from 'react';
import {HardDrive,Trash2} from 'lucide-react';
import {api} from '../app/api';

interface ManagedDownload {id:string;name:string;modelId?:string;bytes?:number;error?:string}
export function ModelStorage({revision,onChange}:{revision:unknown;onChange:()=>void}){
 const [items,setItems]=useState<ManagedDownload[]>([]);
 const [remove,setRemove]=useState<ManagedDownload>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const refresh=()=>api<{downloads:ManagedDownload[]}>('/model-storage');
 useEffect(()=>{
  let active=true;
  refresh().then(value=>{if(active)setItems(value.downloads);}).catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[revision]);
 const cleanup=async()=>{
  if(!remove)return;
  setBusy(true);setError('');
  try{
   await api('/model-storage/'+encodeURIComponent(remove.id),{method:'DELETE',body:JSON.stringify({confirm:true})});
   setItems(previous=>previous.filter(item=>item.id!==remove.id));setRemove(undefined);onChange();
  }catch(error){
   setError((error as Error).message);
   refresh().then(value=>setItems(value.downloads)).catch(()=>{});
  }finally{setBusy(false);}
 };
 return <section className="section-gap" aria-label="Managed model disk usage">
  <h4>Managed model storage</h4>
  <p className="form-note">Downloads stay on disk when a model is removed from the library. You can reclaim their space here.</p>
  {error&&<p role="alert" className="message-error">{error}</p>}
  {!items.length&&<p className="form-note">No completed managed downloads.</p>}
  {items.map(item=><article key={item.id} className="settings-info-row">
   <HardDrive size={15}/><div><strong>{item.name}</strong><small>{item.error??((item.bytes??0)/1024**3).toLocaleString(undefined,{maximumFractionDigits:2})+' GiB'}{!item.modelId?' · Removed from library':''}</small></div>
   {remove?.id===item.id?<div className="button-group"><p>Delete the downloaded weights from disk? A library entry still using this copy will also be removed.</p><button className="secondary-button compact" disabled={busy} onClick={()=>setRemove(undefined)}>Cancel</button><button className="secondary-button compact danger" disabled={busy} onClick={()=>void cleanup()}>{busy?'Deleting…':'Delete files'}</button></div>
   :<button className="secondary-button compact" disabled={busy||!!item.error} onClick={()=>setRemove(item)}><Trash2 size={14}/>Delete managed files</button>}
  </article>)}
 </section>;
}
