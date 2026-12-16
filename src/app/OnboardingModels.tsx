import {useEffect,useState} from 'react';
import {ArrowRight,Download,Library,Search,PlugZap,Check,X,ExternalLink,Loader2,Pause,Play,Square} from 'lucide-react';
import {ModelLibrary} from '#desktop-ui';
import {ModelRecommendations} from '../settings/ModelRecommendations';
import {ModelConnections} from '../settings/ModelConnections';
import {ChoiceSelect} from '../settings/ChoiceSelect';
import {api} from './api';

export function OnboardingModels({options,onSelect,selected,onRefresh,onError,view,onViewChange,libraryConfirmed,onLibraryConfirmedChange,hardwareBudget,onHardwareBudgetChange,editingSystem,onEditingSystemChange,hardwareRetryKey}:any){
 const [tier,setTier]=useState<any>(null),[models,setModels]=useState<any[]|null>(null),[providers,setProviders]=useState<any[]>([]),[busy,setBusy]=useState(''),[pickedModel,setPickedModel]=useState<any>(null),[downloads,setDownloads]=useState<any[]>([]),[activeDownloadId,setActiveDownloadId]=useState<string>('');
 const refresh=async()=>{setProviders(await api('/entities/providers'));await onRefresh();};
 useEffect(()=>{void refresh().catch((error:Error)=>onError(error.message));},[]);
 useEffect(()=>{
  if(view!=='downloading')return;
  let active=true;
  const load=()=>api('/model-library/downloads').then(data=>{
   if(!active)return;
   const list=data.downloads??[];
   setDownloads(list);
   const current=list.find((j:any)=>j.id===activeDownloadId)??list[0];
   if(current?.status==='completed')void refresh();
  }).catch(()=>{});
  void load();
  const timer=setInterval(load,800);
  return()=>{active=false;clearInterval(timer);};
 },[view,activeDownloadId]);
 const controlDownload=async(id:string,action:'pause'|'resume'|'cancel')=>{
  try{
   await api('/model-library/downloads/'+id+'/'+action,{method:'POST'});
   const data=await api('/model-library/downloads');
   setDownloads(data.downloads??[]);
   if(action==='cancel')onViewChange('library');
  }catch(error){onError((error as Error).message);}
 };
 const open=async(next:string)=>{onViewChange(next);if(next==='import'){setModels(null);try{setModels((await api('/model-library/ollama')).models);}catch(error){setModels([]);onError((error as Error).message);}}};
 const chooseTier=async(choice:any)=>{
  const nextTier=choice?.tier??choice;
  const match=choice?.model;
  setTier(nextTier);
  if(!match){onViewChange('search');return;}
  setBusy(match.id);
  try{
   const source=await api('/model-library/source?repo='+encodeURIComponent(match.id));
   const variants=source.ggufFiles??[];
   const cap=nextTier?.maxWeightGiB??hardwareBudget??0;
   const fitting=variants.filter((file:any)=>file.size&&file.size/1024**3<=cap);
   const available=fitting.length?fitting:variants;
   const preferred=available.find((file:any)=>/q4_k_m/i.test(file.name))??available.find((file:any)=>/q4/i.test(file.name))??available[0];
   setPickedModel({tier:nextTier,model:match,source,variants:available,file:preferred?.name??'',projector:source.projectorFiles?.length===1?source.projectorFiles[0].name:''});
  }catch(error){onError((error as Error).message);}
  finally{setBusy('');}
 };
 const startPickedDownload=async()=>{
  if(!pickedModel)return;
  setBusy('download');
  try{
   const {source,file,projector,variants}=pickedModel;
   const weights=variants.find((variant:any)=>variant.name===file)?.shards??[file];
   const files=[...weights,...(projector?[projector]:[]),...source.resources];
   if(!file||!files?.length)throw new Error(source.reason||'No compatible model files are available');
   const job=await api('/model-library/download',{method:'POST',body:JSON.stringify({repo:source.repo,revision:source.revision,files,task:'chat',projector:projector||undefined,configuration:{engine:'llama.cpp'}})});
   setDownloads(previous=>[job,...previous]);
   setActiveDownloadId(job.id);
   setPickedModel(null);
   onViewChange('downloading');
  }catch(error){onError((error as Error).message);}
  finally{setBusy('');}
 };
 return <div className="onboarding-model-setup">
 {view==='menu'&&<div className="onboarding-vertical-options">{<><button onClick={()=>void open('library')}><Library size={22}/><span><strong>Model library</strong><small>Find a model for your device</small></span><ArrowRight size={17}/></button><button onClick={()=>void open('import')}><Download size={22}/><span><strong>Import from Ollama</strong><small>Use models already on this computer</small></span><ArrowRight size={17}/></button></>}<button onClick={()=>void open('provider')}><PlugZap size={22}/><span><strong>Connect your provider</strong><small>Add a local or cloud connection</small></span><ArrowRight size={17}/></button></div>}
 {view==='library'&&<><ModelRecommendations onboarding confirmed={libraryConfirmed} onConfirmedChange={onLibraryConfirmedChange} onBudgetChange={onHardwareBudgetChange} editing={editingSystem} onEditingChange={onEditingSystemChange} retryKey={hardwareRetryKey} onSelect={chooseTier}/>{libraryConfirmed&&<button className="onboarding-find-own" onClick={()=>{setTier(null);onViewChange('search');}}><Search size={18}/><span>Find It Yourself</span><ArrowRight size={16}/></button>}{pickedModel&&<div className="model-source-backdrop" onClick={()=>{if(busy!=='download')setPickedModel(null);}}><section className="model-source-dialog" role="dialog" aria-modal="true" aria-label={pickedModel.tier.label+' model details'} onClick={event=>event.stopPropagation()}><header><h4>{pickedModel.model.name}</h4><button className="icon-button" aria-label="Close model details" disabled={busy==='download'} onClick={()=>setPickedModel(null)}><X size={18}/></button></header><div className="model-detail-meta"><p className="form-note">Tier: {pickedModel.tier.label}</p><p className="form-note">Repository: {pickedModel.source.repo}</p><p className="form-note">Publisher: {pickedModel.model.publisher}</p><p className="form-note">Estimated Q4 weights: {pickedModel.model.estimatedWeightGiB.toFixed(1)} GiB</p>{pickedModel.source.license&&<p className="form-note">License: {String(pickedModel.source.license)}</p>}</div><a className="secondary-button" href={'https://huggingface.co/'+pickedModel.source.repo} target="_blank" rel="noreferrer"><ExternalLink size={14}/>Open publisher page</a><label>Download variant<select aria-label="Download variant" value={pickedModel.file} onChange={event=>setPickedModel({...pickedModel,file:event.target.value})}>{pickedModel.variants.map((file:any)=><option key={file.name} value={file.name}>{file.name}{file.shards?.length?' · '+file.shards.length+' shards':''}{file.size?' · '+(file.size/1024**3).toFixed(2)+' GiB':''}</option>)}</select></label><div className="button-group"><button className="secondary-button" disabled={busy==='download'} onClick={()=>setPickedModel(null)}>Cancel</button><button className="primary-button" disabled={busy==='download'||!pickedModel.file} onClick={()=>void startPickedDownload()}>{busy==='download'?'Starting…':'Start download'}</button></div></section></div>}</>}
 {view==='search'&&<div className="onboarding-model-panel"><ModelLibrary showSearch detailOnly hardwareBudget={hardwareBudget} recommendation={tier} onRefresh={refresh} onError={onError} onDownloadStarted={(job:any)=>{setDownloads(previous=>[job,...previous]);setActiveDownloadId(job.id);onViewChange('downloading');}}/></div>}
 {view==='downloading'&&(()=>{
  const job=downloads.find((j:any)=>j.id===activeDownloadId)??downloads[0];
  if(!job)return <div className="downloading-page-card"><div className="downloading-page-head"><Loader2 size={20} className="spin"/><strong>Preparing download…</strong></div></div>;
  const p=job.progress;
  const percent=job.status==='completed'?100:p?.totalBytes>0?Math.min(100,Math.round(((p.bytes??0)/p.totalBytes)*100)):p?.totalFiles>0?Math.min(100,Math.round(((p.completedFiles??0)/p.totalFiles)*100)):0;
  return <div className="downloading-page-card">
   <div className="downloading-page-head">
    <div className="downloading-page-title">
     {job.status==='completed'?<Check size={20}/>:job.status==='paused'?<Pause size={20}/>:<Loader2 size={20} className="spin"/>}
     <div><strong>{job.repo}</strong><small role="status">{job.status}</small></div>
    </div>
    <span className="downloading-percent">{percent}%</span>
   </div>
   <progress className="downloading-progress" aria-label={'Download progress for '+job.repo} max={100} value={percent}/>
   <div className="downloading-meta">
    {p&&<small>{p.totalBytes?((p.bytes??0)/1024**3).toFixed(2)+' / '+(p.totalBytes/1024**3).toFixed(2)+' GiB':(p.completedFiles??0)+' / '+(p.totalFiles??0)+' files'}{p.file?' · '+p.file:''}</small>}
    {job.status==='completed'&&<small>Download complete. Your model is ready in Ready to use below.</small>}
    {job.error&&<small className="danger">{job.error}</small>}
   </div>
   <div className="button-group downloading-actions">
    {(job.status==='downloading'||job.status==='queued')&&<button type="button" className="secondary-button" onClick={()=>void controlDownload(job.id,'pause')}><Pause size={15}/>Pause</button>}
    {(job.status==='paused'||job.status==='failed')&&<button type="button" className="primary-button" onClick={()=>void controlDownload(job.id,'resume')}><Play size={15}/>Resume</button>}
    {job.status!=='completed'&&job.status!=='cancelled'&&<button type="button" className="secondary-button" onClick={()=>void controlDownload(job.id,'cancel')}><Square size={15}/>Cancel &amp; stop</button>}
   </div>
  </div>;
 })()}
 {view==='provider'&&<ModelConnections inline initialAdd providers={providers} onRefresh={()=>void refresh().catch((error:Error)=>onError(error.message))} onError={onError}/>}
 {view==='import'&&<div className="onboarding-model-panel">{models===null?<p role="status">Finding downloaded models…</p>:models.length===0?<p>No Ollama models were found on this computer.</p>:models.map(model=><div className="onboarding-model-row" key={model.id}><strong>{model.name}</strong><button className="secondary-button" disabled={!!busy||!model.available} onClick={async()=>{setBusy(model.id);try{const imported=await api('/model-library/ollama/import',{method:'POST',body:JSON.stringify({id:model.id})});await refresh();onSelect('builtin|'+imported.id);}catch(error){onError((error as Error).message);}finally{setBusy('');}}}>{busy===model.id?'Importing…':selected==='builtin|'+model.id?<Check size={14}/>:<Download size={14}/>}Import</button></div>)}</div>}
 {options.length>0&&<label className="onboarding-ready-model">Ready to use<ChoiceSelect aria-label="Choose a model" value={selected} onChange={(event:any)=>onSelect(event.target.value)}><option value="">Choose a model</option>{options.map((model:any)=><option key={model.providerId+'|'+model.id} value={model.providerId+'|'+model.id}>{model.name??model.id}</option>)}</ChoiceSelect></label>}
 </div>;
}
