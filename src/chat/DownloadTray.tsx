import {useEffect,useState} from 'react';
import {Check,Loader2,Pause,Play,X} from 'lucide-react';
import {api} from '../app/api';

export function DownloadTray({onRefresh}:{onRefresh?:()=>void}){
 const [downloads,setDownloads]=useState<any[]>([]);
 const [dismissed,setDismissed]=useState<Set<string>>(new Set());
 const [showAll,setShowAll]=useState(false);
 const [error,setError]=useState('');

 useEffect(()=>{
  let active=true;
  const load=()=>api('/model-library/downloads').then(data=>{
   if(!active)return;
   const list=(data.downloads??[]).filter((j:any)=>j.status!=='cancelled');
   setDownloads(prev=>{
    const prevDone=new Set(prev.filter((j:any)=>j.status==='completed').map((j:any)=>j.id));
    if(list.some((j:any)=>j.status==='completed'&&!prevDone.has(j.id)))void onRefresh?.();
    return list;
   });
  }).catch(()=>{});
  void load();
  const timer=setInterval(load,1000);
  const onPoke=()=>void load();
  window.addEventListener('horizon-download-updated',onPoke);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('horizon-download-updated',onPoke);};
 },[]);

 const control=async(id:string,action:'pause'|'resume'|'cancel')=>{
  setError('');
  try{
   await api('/model-library/downloads/'+id+'/'+action,{method:'POST'});
   if(action==='cancel'){
    setDownloads(prev=>prev.filter(j=>j.id!==id));
   }else{
    const data=await api('/model-library/downloads');
    setDownloads((data.downloads??[]).filter((j:any)=>j.status!=='cancelled'));
   }
  }catch(failure){setError('Could not '+action+' the download. '+(failure as Error).message);}
 };

 const visible=downloads.filter(j=>!dismissed.has(j.id)&&(j.status==='downloading'||j.status==='queued'||j.status==='paused'||j.status==='failed'||j.status==='completed'))
  .sort((a,b)=>Number(a.status==='completed')-Number(b.status==='completed'));
 if(!visible.length&&!error)return null;

 return <div className="download-tray" aria-label="Model downloads">
  {error&&<p className="message-error" role="alert">{error}</p>}
  {(showAll?visible:visible.slice(0,2)).map(job=>{
   const p=job.progress;
   const pct=job.status==='completed'?100:p?.totalBytes>0?Math.min(100,Math.round(((p.bytes??0)/p.totalBytes)*100)):p?.totalFiles>0?Math.min(100,Math.round(((p.completedFiles??0)/p.totalFiles)*100)):0;
   return <div className="download-tray-card" key={job.id}>
    <div className="download-tray-head">
     <div className="download-tray-title">
      {job.status==='completed'?<Check size={16}/>:job.status==='paused'?<Pause size={16}/>:<Loader2 size={16} className="spin"/>}
      <div>
       <strong>{job.repo.split('/').pop()??job.repo}</strong>
       <small>{job.status}{job.throttled?' · Speed limited':''}{p?.file?` · ${p.file}`:''}</small>
      </div>
     </div>
     <span className="download-tray-pct">{pct}%</span>
     {job.status==='completed'&&<button type="button" className="icon-button" aria-label="Dismiss" onClick={()=>setDismissed(prev=>new Set([...prev,job.id]))}><X size={14}/></button>}
    </div>
    <progress max={100} value={pct}/>
    <div className="download-tray-foot">
     <small>{job.status==='failed'&&job.error?job.error:p?.totalBytes?`${((p.bytes??0)/1024**3).toFixed(2)} / ${(p.totalBytes/1024**3).toFixed(2)} GB`:job.status==='completed'?'Ready in On-device models':'Preparing download…'}</small>
     <div className="button-group">
      {(job.status==='downloading'||job.status==='queued')&&<button type="button" className="secondary-button compact" onClick={()=>void control(job.id,'pause')}><Pause size={12}/>Pause</button>}
      {(job.status==='paused'||job.status==='failed')&&<button type="button" className="primary-button compact" onClick={()=>void control(job.id,'resume')}><Play size={12}/>Resume</button>}
      {job.status!=='completed'&&<button type="button" className="secondary-button compact" onClick={()=>void control(job.id,'cancel')}><X size={12}/>Cancel</button>}
     </div>
    </div>
   </div>;
  })}
  {visible.length>2&&<button className="secondary-button compact" type="button" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>{showAll?'Show fewer downloads':`Show all ${visible.length} downloads`}</button>}
 </div>;
}
