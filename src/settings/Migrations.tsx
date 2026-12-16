import {useEffect,useState} from 'react';
import {Download,RotateCcw,ShieldCheck} from 'lucide-react';
import {api} from '../app/api';

interface Backup {id:string;createdAt:string;location:string;bytes?:number;integrity:'unchecked'|'verified'|'changed'|'missing'}
interface BackupStatus {backups:Backup[];pending:{id:string}|null;activeWork:boolean}
const integrity:Record<Backup['integrity'],string>={unchecked:'Verification needed',verified:'Checksum verified',changed:'Checksum failed',missing:'File missing'};

export function Migrations({onError}:{onError:(message:string)=>void}){
 const [data,setData]=useState<BackupStatus>(),[busy,setBusy]=useState(''),[notice,setNotice]=useState('');
 const [restore,setRestore]=useState<Backup>(),[confirm,setConfirm]=useState(false);
 const refresh=()=>api<BackupStatus>('/database-backups');
 useEffect(()=>{
  let active=true;
  const load=()=>void refresh().then(result=>{if(active)setData(result);}).catch(error=>{if(active)onError(error.message);});
  load();
  const timer=setInterval(load,7000);
  return ()=>{active=false;clearInterval(timer);};
 },[]);
 const action=async(label:string,task:()=>Promise<string>)=>{
  if(busy)return;
  setBusy(label);setNotice('');
  try{setNotice(await task());setData(await refresh());}
  catch(error){onError((error as Error).message);}
  finally{setBusy('');}
 };
 const pending=data?.pending;
 return <section className="section-gap">
  <div className="settings-page-heading"><h3>Backups and recovery</h3><button className="secondary-button" disabled={!!busy||data?.activeWork} onClick={()=>void action('Preparing backup',async()=>{await api('/migrations/prepare',{method:'POST'});return 'Database backup created.';})}>Create database backup</button></div>
  {data?.activeWork&&<p className="form-note">Finish or pause active work before preparing a backup or a restore.</p>}
  {busy&&<p role="status">{busy}…</p>}{notice&&<p className="form-note" role="status">{notice}</p>}
  {pending&&<div className="settings-info-row"><p>Database restore scheduled for the next full restart.</p><button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>void action('Cancelling restore',async()=>{await api('/database-backups/pending',{method:'DELETE'});return 'Pending restore cancelled.';})}>Cancel pending restore</button></div>}
  {data&&!data.backups.length&&<p className="form-note">No database backups yet.</p>}
  {data?.backups.map(item=><article className="database-backup" key={item.id}><div><strong>{new Date(item.createdAt).toLocaleString()}</strong><p className="form-note">{item.bytes!==undefined?(item.bytes/1024**2).toLocaleString(undefined,{maximumFractionDigits:2})+' MiB · ':''}{integrity[item.integrity]}</p><small>{item.location}</small></div>
   <div className="button-group">
    <button className="secondary-button compact" disabled={!!busy||item.integrity==='missing'} onClick={()=>void action('Checking backup',async()=>{const result=await api('/database-backups/'+item.id+'/verify',{method:'POST'});return result.verified?'Backup checksum verified.':'Backup checksum did not match.';})}><ShieldCheck size={14}/>Verify</button>
    {item.integrity!=='missing'&&<><a className="secondary-button compact" href={'/api/database-backups/'+item.id+'/download/database'} download><Download size={14}/>Database</a><a className="secondary-button compact" href={'/api/database-backups/'+item.id+'/download/manifest'} download>Manifest</a></>}
    <button className="secondary-button compact" disabled={!!busy||!!pending||data.activeWork||item.integrity!=='verified'} onClick={()=>{setConfirm(false);setRestore(item);}}><RotateCcw size={14}/>Restore</button>
   </div>
   {restore?.id===item.id&&!pending&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();if(confirm)void action('Preparing restore',async()=>{await api('/migrations/'+item.id+'/prepare-rollback',{method:'POST'});setRestore(undefined);return 'Restore prepared. Fully quit and reopen Horizon to apply it.';});}}>
    <label className="checkbox-label"><input type="checkbox" checked={confirm} onChange={event=>setConfirm(event.target.checked)}/>Restore this database after fully restarting Horizon. Workspace files and external actions are outside this restore.</label>
    <div className="button-group"><button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>setRestore(undefined)}>Cancel</button><button className="primary-button compact" disabled={!confirm||!!busy||data.activeWork}>Schedule restore</button></div>
   </form>}
  </article>)}
 </section>;
}
