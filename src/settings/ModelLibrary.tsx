import {ProviderLogo} from '../chat/ProviderLogo';
import {ModelRecommendations} from './ModelRecommendations';
import {openInBrowser} from '../browser/navigation';
import {useEffect,useState,useRef} from 'react';import {Download,Search,ExternalLink,X,SlidersHorizontal,Info,CheckCircle2,AlertTriangle} from 'lucide-react';import {api} from '../app/api';
export function ModelLibrary({onError,onRefresh,recommendation,modelKind,browseOnly=false,showSearch=!browseOnly,detailOnly=false,hardwareBudget,onDownloadStarted}:any){
 const [browsing,setBrowsing]=useState(!!recommendation||browseOnly||detailOnly||modelKind==='voice');const [budget,setBudget]=useState<number|null>(null);const [loadingMore,setLoadingMore]=useState(false);const [cursor,setCursor]=useState<string|null>(null);const sentinel=useRef<HTMLDivElement>(null),paging=useRef(false),generation=useRef(0);const [tier,setTier]=useState<any>(recommendation??null); const [kind,setKind]=useState(modelKind??'chat'); const [filterOpen,setFilterOpen]=useState(false); const [compatOnly,setCompatOnly]=useState(false); const [query,setQuery]=useState(modelKind==='voice'?'whisper':''),[format,setFormat]=useState(modelKind==='voice'?'safetensors':'gguf'),[models,setModels]=useState<any[]>([]),[loading,setLoading]=useState(false),[busy,setBusy]=useState(''),[downloads,setDownloads]=useState<any[]>([]),[selection,setSelection]=useState<any>(null),[error,setError]=useState(''),[reason,setReason]=useState('');
 useEffect(()=>{setTier(recommendation??null);},[recommendation]);
 const fail=(error:any)=>{const text=String(error?.message??error);setError(text);onError(text);};
 const catalogUrl='/model-library/catalog?q='+encodeURIComponent(query)+'&format='+format+'&kind='+kind;
 useEffect(()=>{
  const version=++generation.current;
  paging.current=false;
  setLoadingMore(false);
  setLoading(browsing);
  setModels([]);
  setCursor(null);
  if(!browsing)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   setError('');
   try{
    const data=await api(catalogUrl,{signal:controller.signal});
    if(version!==generation.current)return;
    setModels(data.models);
    setBudget(data.hardware?.weightBudgetGiB??null);
    setCursor(data.nextCursor??null);
    setReason(data.reason??'');
   }catch(error){
    if(version===generation.current)fail(error);
   }finally{
    if(version===generation.current)setLoading(false);
   }
  },350);
  return ()=>{
   ++generation.current;
   controller.abort();
   clearTimeout(timer);
  };
 },[catalogUrl,browsing]);
 const loadMore=async()=>{
  if(!cursor||paging.current||loading||!browsing)return;
  const page=cursor,version=generation.current;
  paging.current=true;
  setLoadingMore(true);
  try{
   const data=await api(catalogUrl+'&cursor='+encodeURIComponent(page));
   if(version!==generation.current)return;
   setModels(previous=>{
    const ids=new Set(previous.map(model=>model.id));
    return [...previous,...data.models.filter((item:any)=>{
     if(ids.has(item.id))return false;
     ids.add(item.id);
     return true;
    })];
   });
   setCursor(data.nextCursor&&data.nextCursor!==page?data.nextCursor:null);
  }catch(error){
   if(version===generation.current)fail(error);
  }finally{
   if(version===generation.current){
    paging.current=false;
    setLoadingMore(false);
   }
  }
 };
 useEffect(()=>{if(!cursor||loading||!sentinel.current)return;const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))void loadMore();},{rootMargin:'180px'});observer.observe(sentinel.current);return()=>observer.disconnect();},[cursor,loading,loadingMore,query,format,kind]);
 const [limit,setLimit]=useState(0),[limitBusy,setLimitBusy]=useState(false);
 useEffect(()=>{
  let active=true;
  api('/model-library/download-preferences').then(value=>{if(active)setLimit(value.bytesPerSecond/1024||0);}).catch(()=>{});
  return ()=>{active=false;};
 },[]);
 const saveLimit=async()=>{
  setLimitBusy(true);
  try{await api('/model-library/download-preferences',{method:'PATCH',body:JSON.stringify({bytesPerSecond:Math.round(limit*1024)})});}
  catch(error){fail(error);}finally{setLimitBusy(false);}
 };
 const refreshedDownloads=useRef(new Set<string>());
 const refreshModels=useRef(onRefresh);refreshModels.current=onRefresh;
 useEffect(()=>{const completed=downloads.filter(job=>job.status==='completed'&&!refreshedDownloads.current.has(job.id));if(!completed.length)return;for(const job of completed)refreshedDownloads.current.add(job.id);void refreshModels.current?.();},[downloads]);
 const refreshDownloads=()=>api('/model-library/downloads').then(data=>setDownloads(data.downloads));
 useEffect(()=>{let active=true;const load=()=>api('/model-library/downloads').then(data=>{if(active)setDownloads(data.downloads);}).catch(()=>{});void load();const timer=setInterval(load,1000);return()=>{active=false;clearInterval(timer);};},[]);
 const controlDownload=async(id:string,action:string)=>{try{await api('/model-library/downloads/'+id+'/'+action,{method:'POST'});await refreshDownloads();onRefresh();}catch(error){fail(error);}};
 useEffect(()=>{if(!selection)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!busy)setSelection(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[selection,busy]);
 useEffect(()=>{
  if(!browsing)return;
  const controller=new AbortController();
  let syncing=false;
  const sync=async()=>{
   if(syncing)return;
   syncing=true;
   try{
    const data=await api(catalogUrl,{signal:controller.signal});
    if(controller.signal.aborted)return;
    const fresh=new Map<string,any>(data.models.map((model:any)=>[model.id,model]));
    setModels(previous=>previous.map(model=>fresh.get(model.id)??model));
    setBudget(data.hardware?.weightBudgetGiB??null);
    setReason(data.reason??'');
   }catch{
    // Keep the loaded catalog usable when a background refresh fails.
   }finally{syncing=false;}
  };
  const timer=setInterval(sync,30000);
  window.addEventListener('focus',sync);
  return ()=>{
   controller.abort();
   clearInterval(timer);
   window.removeEventListener('focus',sync);
  };
 },[catalogUrl,browsing]);
 const inspect=async(model:any,mode:string)=>{setBusy(model.id);setError('');try{const source=await api('/model-library/source?repo='+encodeURIComponent(model.id));const variants=source.ggufFiles??[];const cap=tier?.maxWeightGiB??hardwareBudget??budget??0;const fitting=variants.filter((file:any)=>file.size&&file.size/1024**3<=cap);const available=mode==='detail'?variants:(fitting.length?fitting:variants);const preferred=(fitting.length?fitting:available).find((file:any)=>/q4_k_m/i.test(file.name))??(fitting.length?fitting:available).find((file:any)=>/q4/i.test(file.name))??available[0];const useGguf=kind!=='voice'&&(format==='gguf'||format==='all'&&variants.length>0);
 const useSafe=source.safetensorsFiles?.length&&(kind==='voice'||source.engine!=='mlx'||model.formats?.includes('mlx')||format==='mlx');
 setSelection({model,source,mode,variants:available,allVariants:variants,fittingCount:fitting.length,file:useGguf?preferred?.name:(useSafe?'safetensors':''),preferredGguf:preferred?.name,useGguf,
  canChooseFormat:kind==='chat'&&format==='all'&&variants.length>0&&!!useSafe,
  projector:source.projectorFiles?.length===1?source.projectorFiles[0].name:''});}catch(error){fail(error);}finally{setBusy('');}};
 const quickDownload=async(model:any)=>{setBusy('dl:'+model.id);setError('');try{const source=await api('/model-library/source?repo='+encodeURIComponent(model.id));const variants=source.ggufFiles??[];const cap=tier?.maxWeightGiB??hardwareBudget??budget??0;const fitting=variants.filter((file:any)=>file.size&&file.size/1024**3<=cap);const available=fitting.length?fitting:variants;const preferred=available.find((file:any)=>/q4_k_m/i.test(file.name))??available.find((file:any)=>/q4/i.test(file.name))??available[0];const useGguf=kind!=='voice'&&(format==='gguf'||format==='all'&&variants.length);const usableWeights=kind==='voice'||source.engine!=='mlx'||model.formats?.includes('mlx')||format==='mlx';const file=useGguf?preferred?.name:usableWeights?'safetensors':'';const projector=source.projectorFiles?.length===1?source.projectorFiles[0].name:'';const files=useGguf?[...(preferred?.shards??[file]),...(projector?[projector]:[]),...source.resources]:source.safetensorsFiles;if(!file||!files?.length)throw new Error(source.reason||'No compatible model files are available in this repository');const job=await api('/model-library/download',{method:'POST',body:JSON.stringify({repo:source.repo,revision:source.revision,files,task:kind==='voice'?'speech':'chat',projector:useGguf&&projector?projector:undefined,configuration:{engine:useGguf?'llama.cpp':source.engine??'auto'}})});setDownloads(previous=>[job,...previous]);onDownloadStarted?.(job);}catch(error){fail(error);}finally{setBusy('');}};
 const start=async()=>{if(!selection)return;setBusy('download');setError('');try{const {source,file,useGguf}=selection;const weights=selection.allVariants.find((variant:any)=>variant.name===file)?.shards??[file];const files=useGguf?[...weights,...(selection.projector?[selection.projector]:[]),...source.resources]:source.safetensorsFiles;if(!file||!files?.length)throw new Error(source.reason||'No compatible model files are available in this repository');const job=await api('/model-library/download',{method:'POST',body:JSON.stringify({repo:source.repo,revision:source.revision,files,task:kind==='voice'?'speech':'chat',projector:useGguf?selection.projector:undefined,configuration:{engine:useGguf?'llama.cpp':source.engine??'auto'}})});setDownloads(previous=>[job,...previous]);setSelection(null);onDownloadStarted?.(job);}catch(error){fail(error);}finally{setBusy('');}};
 const openPublisher=async()=>{try{const url='https://huggingface.co/'+selection.source.repo;await openInBrowser(url);}catch(error){fail(error);}};
 if(!browsing)return <section className="model-library-fit"><ModelRecommendations onSelect={(value:any)=>{setTier(value);setBrowsing(true);}}/><button className="onboarding-find-own" onClick={()=>{setTier(null);setBrowsing(true);}}>Find It Yourself</button></section>;
 const activeBudget=tier?.maxWeightGiB??hardwareBudget??budget;
 const filterActive=compatOnly||format!=='gguf'||kind!==(modelKind??'chat');
 const visibleModels=models
  .filter(model=>!tier||(model.estimatedWeightGiB!=null&&model.estimatedWeightGiB<=tier.maxWeightGiB))
  .filter(model=>!compatOnly||activeBudget==null||(model.estimatedWeightGiB!=null&&model.estimatedWeightGiB<=activeBudget))
  .slice()
  .sort((a,b)=>{
   if(activeBudget==null)return 0;
   const aFits=a.estimatedWeightGiB!=null&&a.estimatedWeightGiB<=activeBudget;
   const bFits=b.estimatedWeightGiB!=null&&b.estimatedWeightGiB<=activeBudget;
   if(aFits!==bFits)return aFits?-1:1;
   if(aFits&&bFits){
    const diff=Math.abs(a.estimatedWeightGiB-activeBudget*.8)-Math.abs(b.estimatedWeightGiB-activeBudget*.8);
    if(Math.abs(diff)>0.05)return diff;
   }
   return Number(b.downloads??0)-Number(a.downloads??0);
  });
 return <section className="model-library-view"><h3>Model library</h3>
  {showSearch&&<div className="model-catalog-toolbar"><div className="model-catalog-search"><Search size={16}/><input aria-label="Search model library" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search models, publishers, or sizes…"/>{query&&<button type="button" className="icon-button" aria-label="Clear search" onClick={()=>setQuery('')}><X size={14}/></button>}<div className="model-format-menu"><button type="button" className={'icon-button'+(filterActive?' active':'')} aria-label="Filter models" aria-expanded={filterOpen} onClick={()=>setFilterOpen(!filterOpen)}><SlidersHorizontal size={17}/></button>{filterOpen&&<><div className="model-filter-dismiss" onClick={()=>setFilterOpen(false)}/><div className="model-format-popover" role="group" aria-label="Model library filters" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setFilterOpen(false);}}}><strong>Compatibility</strong><button type="button" aria-pressed={!compatOnly} onClick={()=>{setCompatOnly(false);setFilterOpen(false);}}>All models{!compatOnly&&<span>✓</span>}</button><button type="button" aria-pressed={compatOnly} onClick={()=>{setCompatOnly(true);setFilterOpen(false);}}>Compatible only{compatOnly&&<span>✓</span>}</button><strong>Model type</strong>{[['chat','Chat models'],['voice','Voice models']].map(([value,label])=><button key={value} type="button" aria-pressed={kind===value} onClick={()=>{setKind(value);setFormat(value==='voice'?'safetensors':'gguf');setTier(null);setQuery(value==='voice'?'whisper':'');setFilterOpen(false);}}>{label}{kind===value&&<span>✓</span>}</button>)}<strong>Model format</strong>{(kind==='voice'?[['safetensors','Safetensors']]:[['all','All formats'],['gguf','GGUF'],['safetensors','Safetensors'],['mlx','MLX']]).map(([value,label])=><button key={value} type="button" aria-pressed={format===value} onClick={()=>{setFormat(value);setFilterOpen(false);}}>{label}{format===value&&<span>✓</span>}</button>)}</div></>}</div></div></div>}
  {!onDownloadStarted&&<details className="section-gap"><summary>Download settings</summary><form className="settings-edit-form" onSubmit={event=>{event.preventDefault();void saveLimit();}}>
   <label>Speed limit per download (KiB/s)<input type="number" min={0} max={262144} value={limit} onChange={event=>setLimit(Number(event.target.value))}/></label>
   <p className="form-note">Set 0 for unlimited or choose at least 64 KiB/s.</p><button className="secondary-button compact" disabled={limitBusy||limit>0&&limit<64}>Save limit</button>
  </form></details>}
  {loading&&<p role="status">Finding models…</p>}{error&&<p role="alert" className="danger">{error}</p>}
  {!onDownloadStarted&&downloads.map(job=><div className="model-download-status" key={job.id}><strong>{job.repo}</strong><span role="status">{job.status}{job.throttled?' · Speed limited':''}</span>{job.progress&&<><progress aria-label={'Download progress for '+job.repo} max={job.progress.totalBytes||job.progress.totalFiles||1} value={job.progress.totalBytes?job.progress.bytes:job.progress.completedFiles}/><small>{job.progress.totalBytes?((job.progress.bytes??0)/1024**3).toFixed(2)+' / '+(job.progress.totalBytes/1024**3).toFixed(2)+' GiB':job.progress.completedFiles+'/'+job.progress.totalFiles+' files'} · {job.progress.file}</small></>}{job.status==='completed'&&<small>{job.task==='speech'?'Ready in Models → Voice.':'Added to Models. Choose it in chat to use it.'}</small>}{job.error&&<small className="danger">{job.error}</small>}<div className="button-group">{job.status==='queued'&&<><button type="button" className="secondary-button compact" onClick={()=>void controlDownload(job.id,'earlier')}>Move earlier</button><button type="button" className="secondary-button compact" onClick={()=>void controlDownload(job.id,'later')}>Move later</button></>}
  {['queued','downloading'].includes(job.status)&&<button className="secondary-button compact" onClick={()=>void controlDownload(job.id,'pause')}>Pause</button>}{['paused','failed'].includes(job.status)&&<button className="secondary-button compact" onClick={()=>void controlDownload(job.id,'resume')}>Resume</button>}{['queued','downloading','paused','failed'].includes(job.status)&&<button className="secondary-button compact" onClick={()=>void controlDownload(job.id,'cancel')}>Cancel download</button>}</div></div>)}
  <div className="model-catalog">{visibleModels.map((model,index)=>{const fits=activeBudget!=null&&model.estimatedWeightGiB!=null&&model.estimatedWeightGiB<=activeBudget;const incompatible=activeBudget!=null&&model.estimatedWeightGiB!=null&&model.estimatedWeightGiB>activeBudget;return <article className={'model-catalog-card'+(detailOnly?' clickable':'')} key={model.id} onClick={detailOnly?()=>{if(!busy)void inspect(model,'detail');}:undefined}><div className="model-publisher"><span>{model.publisher}</span><div className="model-card-badges">{index===0&&fits&&<span className="model-best-badge">Best for your system</span>}{fits&&<span className="model-compat-badge compatible"><CheckCircle2 size={12}/>Compatible</span>}{incompatible&&<span className="model-compat-badge incompatible"><AlertTriangle size={12}/>Exceeds budget</span>}</div></div><h4><span className="model-name-inline"><ProviderLogo name={model.name} publisher={model.publisher} modelId={model.id} basePublisher={model.basePublisher}/>{model.name}</span></h4><p>{Number(model.downloads??0).toLocaleString()} downloads · {Number(model.likes??0).toLocaleString()} likes{model.estimatedWeightGiB!=null?' · ~'+model.estimatedWeightGiB.toFixed(1)+' GiB':' · Unknown weight estimate'}</p>{tier&&<p className="model-fit-note">Estimated weights: {model.estimatedWeightGiB.toFixed(1)} GiB. Check the download variant; context and runtime need additional memory.</p>}<div className="model-catalog-actions">{detailOnly?<><span className="model-card-hint">{busy===model.id?'Loading details…':'Click card for details'}</span><button type="button" className="secondary-button compact model-card-download" disabled={!!busy} onClick={event=>{event.stopPropagation();void quickDownload(model);}}><Download size={14}/>{busy==='dl:'+model.id?'Starting…':'Download'}</button></>:<><button className="secondary-button compact" disabled={!!busy} aria-label={'View '+model.id+' source'} onClick={()=>inspect(model,'source')}><ExternalLink size={14}/>Source</button><button className="secondary-button compact" disabled={!!busy} onClick={()=>inspect(model,'download')}><Download size={14}/>{busy===model.id?'Preparing…':'Download'}</button></>}</div></article>;})}</div>
  <div ref={sentinel} className="model-page-sentinel">{cursor&&<button className="secondary-button compact" disabled={loadingMore} onClick={()=>void loadMore()}>{loadingMore?'Loading…':'Load more models'}</button>}</div>
  {!loading&&!visibleModels.length&&!error&&<p className="form-note">{reason||'No models found. Try a model or publisher name.'}</p>}
  {selection&&(()=>{
   const descriptionParts=[
    selection.source.pipelineTag?selection.source.pipelineTag.replace(/-/g,' '):'Local language model',
    selection.source.ggufMeta?.architecture?`${selection.source.ggufMeta.architecture} architecture`:null,
    selection.source.baseModel?`based on ${Array.isArray(selection.source.baseModel)?selection.source.baseModel[0]:selection.source.baseModel}`:null,
    selection.source.ggufMeta?.contextLength?`${Number(selection.source.ggufMeta.contextLength).toLocaleString()} token context`:null,
    selection.source.projectorFiles?.length?'supports vision input':null,
   ].filter(Boolean);
   return <div className="model-source-backdrop" onClick={()=>{if(!busy)setSelection(null);}}><section className="model-source-dialog" role="dialog" aria-modal="true" aria-label={selection.mode==='detail'?'Model details':selection.mode==='source'?'Model source':'Download model'} onClick={event=>event.stopPropagation()}>
    <header><div><h4>{selection.model.name??selection.source.repo}</h4><small className="form-note">{selection.source.repo}</small></div><button className="icon-button" aria-label="Close model details" disabled={!!busy} onClick={()=>setSelection(null)}><X size={18}/></button></header>
    <p className="model-detail-description">{descriptionParts.join(' · ')}.</p>
    {selection.source.tags?.length>0&&<div className="model-detail-tags">{selection.source.tags.slice(0,8).map((tag:string)=><span key={tag}>{tag}</span>)}</div>}
    <div className="model-detail-grid">
     <div><span>Publisher</span><strong>{selection.model.publisher}</strong></div>
     <div><span>Downloads &amp; likes</span><strong>{Number(selection.source.downloads??selection.model.downloads??0).toLocaleString()} · {Number(selection.source.likes??selection.model.likes??0).toLocaleString()}</strong></div>
     <div><span>Runtime engine</span><strong>{selection.useGguf?'llama.cpp (GGUF)':(selection.source.engine??'auto')}</strong></div>
     <div><span>License</span><strong>{selection.source.license?String(selection.source.license):'Not specified'}</strong></div>
     {selection.source.lastModified&&<div><span>Last updated</span><strong>{new Date(selection.source.lastModified).toLocaleDateString()}</strong></div>}
     <div><span>Revision</span><strong className="model-revision">{String(selection.source.revision??'').slice(0,12)}</strong></div>
    </div>
    {selection.canChooseFormat&&<label>Download format<select value={selection.useGguf?'gguf':'safetensors'} onChange={event=>{
     const useGguf=event.target.value==='gguf';
     setSelection({...selection,useGguf,file:useGguf?selection.preferredGguf:'safetensors'});
    }}><option value="gguf">GGUF</option><option value="safetensors">{selection.source.engine==='mlx'?'MLX Safetensors':'Safetensors'}</option></select></label>}
    {selection.useGguf?<div className="model-variant-section">
     <strong>Available variants ({selection.variants.length})</strong>
     <div className="model-variant-list" role="radiogroup" aria-label="Download variant">
      {selection.variants.map((file:any)=>{
       const sizeGiB=file.size?file.size/1024**3:null;
       const fits=activeBudget==null||sizeGiB==null||sizeGiB<=activeBudget;
       const chosen=selection.file===file.name;
       return <button type="button" key={file.name} role="radio" aria-checked={chosen} className={'model-variant-option'+(chosen?' selected':'')} onClick={()=>setSelection({...selection,file:file.name})}>
        <span className="model-variant-name">{file.name}</span>
        <span className="model-variant-right">
         {sizeGiB!=null&&<small>{sizeGiB.toFixed(2)} GB</small>}
         <span className={'model-compat-badge '+(fits?'compatible':'incompatible')}>{fits?<><CheckCircle2 size={12}/>Compatible</>:<><AlertTriangle size={12}/>Incompatible</>}</span>
        </span>
       </button>;
      })}
     </div>
    </div>:<p className="form-note">{selection.source.safetensorsFiles?.length?selection.source.safetensorsFiles.length+' safetensors and supporting files':selection.source.reason||'No compatible files are available for this format.'}</p>}
    {selection.useGguf&&selection.source.projectorFiles?.length>0&&<div className="model-projector-field"><label htmlFor="vision-projector-select"><strong>Vision projector</strong><small>Optional multimodal adapter for image input</small></label><select id="vision-projector-select" aria-label="Download vision projector" value={selection.projector??''} onChange={event=>setSelection({...selection,projector:event.target.value})}><option value="">Text only — no projector</option>{selection.source.projectorFiles.map((file:any)=><option key={file.name} value={file.name}>{file.name}</option>)}</select></div>}
    {(selection.mode==='source'||selection.mode==='detail')&&selection.source.files?.length>0&&<details className="model-files-details"><summary>All repository files ({selection.source.files.length})</summary><ul className="model-source-files">{selection.source.files.map((file:any)=><li key={file.name}>{file.name}{file.size?' · '+(file.size/1024**3).toFixed(2)+' GB':''}</li>)}</ul></details>}
    {error&&<p role="alert" className="danger">{error}</p>}<div className="button-group model-dialog-footer"><button type="button" className="secondary-button pill" onClick={openPublisher}><ExternalLink size={14}/>Publisher page</button><button type="button" className="primary-button pill" disabled={!!busy||(!selection.file)||(!selection.useGguf&&!selection.source.safetensorsFiles?.length)} onClick={start}>{busy==='download'?'Starting…':'Start download'}</button></div>
   </section></div>;
  })()}
 </section>;
}
