import {createPortal} from 'react-dom';
import {useState,useEffect} from 'react';
import {ChevronDown,Search,Check,Eye,Wrench,RefreshCw,ChevronRight,Compass,Cloud,ArrowLeft,Cpu,CheckCircle2,AlertTriangle,Star,MoreVertical,Settings,FileText,Loader2,Plus} from 'lucide-react';
import {api,shortModel} from '../app/api';
import {ProviderLogo} from './ProviderLogo';

const FAV_KEY='horizon.favoriteModels';
function loadFavorites():any[]{try{const raw=localStorage.getItem(FAV_KEY);return raw?JSON.parse(raw):[];}catch{return[];}}
function extractSizeLabel(name:string):string|null{const m=name.match(/(?:^|[-_ /])(\d+(?:\.\d+)?)\s*([bBmM])(?:[-_ /.]|$)/);return m?m[1]+m[2].toUpperCase():null;}
function extractQuantLabel(filename:string):string{const m=filename.match(/(Q\d+(?:_[A-Z0-9]+)*|IQ\d+(?:_[A-Z0-9]+)*|F16|F32|BF16)/i);return m?m[1].toUpperCase():filename;}

export function ModelPicker({models,model,providerId,onChange,onRefresh,thinking,onThinking,onOpenSettings,disabled=false}:{[key:string]:any}){
 const [open,setOpen]=useState(false);
 const [tab,setTab]=useState<'device'|'discover'|'favorites'|'cloud'>('device');
 const [subView,setSubView]=useState<'list'|'quants'|'card'>('list');
 const [effort,setEffort]=useState(false);
 const [position,setPosition]=useState<any>({});
 const [query,setQuery]=useState('');
 const [catalog,setCatalog]=useState<any[]>([]);
 const [budget,setBudget]=useState<number|null>(null);
 const [catalogLoading,setCatalogLoading]=useState(false);
 const [error,setError]=useState('');
 const [favorites,setFavorites]=useState<any[]>(()=>loadFavorites());
 const [menuFor,setMenuFor]=useState<string|null>(null);
 const [activeModel,setActiveModel]=useState<any>(null);
 const [quantsLoading,setQuantsLoading]=useState(false);
 const [sourceInfo,setSourceInfo]=useState<any>(null);
 const [startingFile,setStartingFile]=useState('');

 const selected=models.find((item:any)=>item.id===model&&item.providerId===providerId);
 const supported=selected?.capabilities?.includes('thinking')||['native','summary'].includes(selected?.reasoningMode);
 const unknown=selected?.capabilitiesKnown===false;

 useEffect(()=>{try{localStorage.setItem(FAV_KEY,JSON.stringify(favorites));}catch{}},[favorites]);

 useEffect(()=>{
  if(!open)return;
  const close=(event:KeyboardEvent)=>{if(event.key==='Escape'){if(menuFor)setMenuFor(null);else if(subView!=='list')setSubView('list');else setOpen(false);}};
  window.addEventListener('keydown',close);
  return()=>window.removeEventListener('keydown',close);
 },[open,menuFor,subView]);

 useEffect(()=>{
  if(!open||(tab!=='discover'&&tab!=='favorites'))return;
  let active=true;
  const timer=setTimeout(()=>{
   setCatalogLoading(true);
   setError('');
   api('/model-library/catalog?q='+encodeURIComponent(query)+'&format=gguf&kind=chat')
    .then(data=>{if(active){setCatalog(data.models??[]);setBudget(data.hardware?.weightBudgetGiB??null);}})
    .catch(err=>{if(active)setError(err.message);})
    .finally(()=>{if(active)setCatalogLoading(false);});
  },220);
  return()=>{active=false;clearTimeout(timer);};
 },[open,tab,query]);

 const isFavorite=(id:string)=>favorites.some(f=>f.id===id);
 const toggleFavorite=(item:any,e:any)=>{
  e.stopPropagation();
  setFavorites(prev=>prev.some(f=>f.id===item.id)?prev.filter(f=>f.id!==item.id):[{id:item.id,name:item.name,publisher:item.publisher??item.providerName??'',estimatedWeightGiB:item.estimatedWeightGiB,providerId:item.providerId,local:item.providerId==='builtin'},...prev]);
 };

 const openQuants=async(item:any)=>{
  setActiveModel(item);
  setSubView('quants');
  setQuantsLoading(true);
  setSourceInfo(null);
  setError('');
  try{
   const repo=item.providerId?item.name:item.id;
   const data=await api('/model-library/source?repo='+encodeURIComponent(repo));
   setSourceInfo(data);
  }catch(err:any){
   setError(err?.message??'Could not load quantizations for this model.');
  }finally{
   setQuantsLoading(false);
  }
 };

 const openCard=async(item:any)=>{
  setMenuFor(null);
  setActiveModel(item);
  setSubView('card');
  setSourceInfo(null);
  setError('');
  const repo=item.id;
  if(/^[\w.-]+\/[\w.-]+$/.test(repo)){
   setQuantsLoading(true);
   try{setSourceInfo(await api('/model-library/source?repo='+encodeURIComponent(repo)));}catch{}finally{setQuantsLoading(false);}
  }
 };

 const startQuantDownload=async(file:any)=>{
  if(!sourceInfo||startingFile)return;
  setStartingFile(file.name);
  setError('');
  try{
   const projector=sourceInfo.projectorFiles?.length===1?sourceInfo.projectorFiles[0].name:undefined;
   const files=[file.name,...(projector?[projector]:[]),...(sourceInfo.resources??[])];
   await api('/model-library/download',{method:'POST',body:JSON.stringify({repo:sourceInfo.repo,revision:sourceInfo.revision,files,task:'chat',projector,configuration:{engine:'llama.cpp'}})});
   window.dispatchEvent(new CustomEvent('horizon-download-updated'));
   setSubView('list');
   setOpen(false);
  }catch(err:any){
   setError(err?.message??String(err));
  }finally{
   setStartingFile('');
  }
 };

 const localModels=models.filter((item:any)=>item.providerId==='builtin'&&((item.name+' '+item.providerName).toLowerCase().includes(query.toLowerCase())));
 const cloudModels=models.filter((item:any)=>item.providerId!=='builtin'&&((item.name+' '+item.providerName).toLowerCase().includes(query.toLowerCase())));
 const sortedCatalog=catalog.slice().sort((a,b)=>{
  if(budget==null)return 0;
  const aFits=a.estimatedWeightGiB!=null&&a.estimatedWeightGiB<=budget;
  const bFits=b.estimatedWeightGiB!=null&&b.estimatedWeightGiB<=budget;
  if(aFits!==bFits)return aFits?-1:1;
  return Number(b.downloads??0)-Number(a.downloads??0);
 });

 const renderActionControls=(item:any,rowKey:string,isLocalOrCloud:boolean)=>{
  const fav=isFavorite(item.id);
  const menuOpen=menuFor===rowKey;
  return <div className="model-row-controls" onClick={e=>e.stopPropagation()}>
   <button type="button" className={'icon-button model-fav-btn'+(fav?' favorited':'')} aria-label={fav?'Remove from favorites':'Add to favorites'} onClick={e=>toggleFavorite(item,e)}><Star size={14} fill={fav?'currentColor':'none'}/></button>
   <div className="model-dots-wrap">
    <button type="button" className="icon-button" aria-label="Model options" aria-expanded={menuOpen} onClick={()=>setMenuFor(menuOpen?null:rowKey)}><MoreVertical size={14}/></button>
    {menuOpen&&<div className="model-dots-menu" role="menu">
     <button type="button" role="menuitem" onClick={()=>{setMenuFor(null);setOpen(false);onOpenSettings?.(isLocalOrCloud&&item.providerId!=='builtin'?'models':'models');}}><Settings size={13}/>Run Setting</button>
     <button type="button" role="menuitem" onClick={()=>void openCard(item)}><FileText size={13}/>Open Model Card</button>
    </div>}
   </div>
  </div>;
 };

 const renderInstalledRow=(item:any)=>{
  const current=model===item.id&&providerId===item.providerId;
  const sizeBadge=extractSizeLabel(item.name);
  return <div className={'model-big-row'+(current?' selected':'')} role="option" aria-selected={current} key={item.providerId+item.id} onClick={()=>{if(!current){onChange(item);setOpen(false);}}}>
   <ProviderLogo name={item.name} publisher={item.providerName}/>
   <div className="model-big-info">
    <div className="model-big-title"><strong>{shortModel(item.name)}</strong>{sizeBadge&&<span className="model-size-pill">{sizeBadge}</span>}{current&&<Check size={14} className="model-check-accent"/>}</div>
    <small>{item.providerName}</small>
    <span className="capabilities">{item.capabilities?.includes('thinking')&&<span>Thinking</span>}{item.capabilities?.includes('vision')&&<span><Eye size={11}/>Vision</span>}{item.capabilities?.includes('tools')&&<span><Wrench size={11}/>Tools</span>}</span>
   </div>
   {renderActionControls(item,item.providerId+':'+item.id,true)}
  </div>;
 };

 const renderDiscoverRow=(item:any)=>{
  const sizeBadge=extractSizeLabel(item.name);
  const fits=budget==null||item.estimatedWeightGiB==null||item.estimatedWeightGiB<=budget;
  return <div className="model-big-row" key={item.id} onClick={()=>void openQuants(item)}>
   <ProviderLogo name={item.name} publisher={item.publisher}/>
   <div className="model-big-info">
    <div className="model-big-title"><strong>{item.name}</strong>{sizeBadge&&<span className="model-size-pill">{sizeBadge}</span>}<span className={'model-compat-icon '+(fits?'compatible':'incompatible')} title={fits?'Compatible with your system':'Exceeds system budget'}>{fits?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}</span></div>
    <small>{item.publisher}{item.estimatedWeightGiB!=null?' · ~'+item.estimatedWeightGiB.toFixed(1)+' GB':''}</small>
   </div>
   {renderActionControls(item,'discover:'+item.id,false)}
  </div>;
 };

 const ggufVariants=sourceInfo?.ggufFiles??[];
 const recommendedQuant=(ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget&&/q4_k_m/i.test(f.name))??ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget&&/q4/i.test(f.name))??ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget)??ggufVariants[0])?.name;

 return <div className="model-picker">
  <button className="model-trigger" aria-label="Select model" disabled={disabled} aria-expanded={open} onClick={event=>{
   const rect=event.currentTarget.getBoundingClientRect();
   const above=rect.top>260;
   const width=Math.min(620,window.innerWidth-24);
   setPosition({left:Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width)),...(above?{bottom:window.innerHeight-rect.top+8,maxHeight:Math.min(620,rect.top-20)}:{top:rect.bottom+8,maxHeight:Math.min(620,window.innerHeight-rect.bottom-20)}),width});
   if(!open){setQuery('');setSubView('list');setMenuFor(null);void onRefresh?.();}
   setOpen(!open);
   setEffort(false);
  }}>
   <span className="model-name">{selected?shortModel(selected.name):'Select model'}</span>
   {supported&&<span className="model-mode-label">{thinking?'Thinking':'Fast'}</span>}
   <ChevronDown size={14}/>
  </button>

  {open&&createPortal(<>
   <div className="popover-dismiss model-dismiss" onClick={()=>{setMenuFor(null);setOpen(false);}}/>
   <div className="model-menu model-menu-big" style={position} onClick={()=>setMenuFor(null)}>
    <div className="popover-title">
     <div className="model-popover-title-left">
      {subView!=='list'&&<button type="button" className="icon-button" aria-label="Back" onClick={()=>setSubView('list')}><ArrowLeft size={16}/></button>}
      <span>{subView==='quants'?`${activeModel?.name??'Model'} · Quantizations`:subView==='card'?`${activeModel?.name??'Model'} · Model Card`:'Select model'}</span>
     </div>
     <div className="model-popover-actions">
      <button type="button" className="icon-button" aria-label="Refresh models" title="Refresh models" onClick={onRefresh}><RefreshCw size={14}/></button>
     </div>
    </div>

    {subView==='list'&&<>
     <div className="model-big-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab==='device'} onClick={()=>setTab('device')}><Cpu size={14}/>On-device</button>
      <button type="button" role="tab" aria-selected={tab==='discover'} onClick={()=>setTab('discover')}><Compass size={14}/>Discover</button>
      <button type="button" role="tab" aria-selected={tab==='favorites'} onClick={()=>setTab('favorites')}><Star size={14}/>Favorites</button>
      <button type="button" role="tab" aria-selected={tab==='cloud'} onClick={()=>setTab('cloud')}><Cloud size={14}/>Cloud</button>
     </div>

     <div className="model-search-row">
      <label className="model-search"><Search size={15}/><input aria-label="Search models" placeholder={tab==='discover'?'Search downloadable models…':'Search models…'} value={query} onChange={event=>setQuery(event.target.value)} autoFocus/></label>
      <button type="button" className={'icon-button model-search-cloud'+(tab==='cloud'?' active':'')} aria-label="Cloud connections" title="Cloud connections" onClick={()=>setTab('cloud')}><Cloud size={16}/></button>
     </div>

     {error&&<p className="danger form-note">{error}</p>}

     <div className="model-options model-big-list" role="listbox" aria-label="Models">
      {tab==='device'&&<>
       {localModels.length>0?localModels.map(renderInstalledRow):<div className="model-empty-box"><p>No on-device models found.</p><button type="button" className="secondary-button compact" onClick={()=>setTab('discover')}><Compass size={14}/>Discover models</button></div>}
      </>}

      {tab==='discover'&&<>
       {catalogLoading&&!sortedCatalog.length&&<p className="empty-note"><Loader2 size={14} className="spin"/> Finding downloadable models…</p>}
       {sortedCatalog.map(renderDiscoverRow)}
       {!catalogLoading&&!sortedCatalog.length&&<p className="empty-note">No models matched your search.</p>}
      </>}

      {tab==='favorites'&&<>
       {favorites.length>0?favorites.filter(f=>(f.name+' '+(f.publisher??'')).toLowerCase().includes(query.toLowerCase())).map(fav=>{
        const installed=models.find((m:any)=>m.id===fav.id);
        return installed?renderInstalledRow(installed):renderDiscoverRow(fav);
       }):<p className="empty-note">No favorite models yet. Click the star on any model to save it here.</p>}
      </>}

      {tab==='cloud'&&<>
       {cloudModels.length>0?<>
        {cloudModels.map(renderInstalledRow)}
        <div className="model-cloud-footer"><button type="button" className="secondary-button compact" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}><Plus size={14}/>Add Connection</button></div>
       </>:<div className="model-cloud-empty">
        <Cloud size={26}/>
        <strong>No connected models</strong>
        <p>Connect a provider to use cloud models or coding agents.</p>
        <div className="model-cloud-connect-grid">
         <button type="button" className="secondary-button" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}>Connect ChatGPT</button>
         <button type="button" className="secondary-button" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}>Connect Anthropic</button>
         <button type="button" className="secondary-button" onClick={()=>{setOpen(false);onOpenSettings?.('agents');}}>Connect Coding Agent</button>
         <button type="button" className="primary-button" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}><Plus size={14}/>Add Connection</button>
        </div>
       </div>}
      </>}
     </div>

     {selected&&tab==='device'&&<div className="model-effort">
      <button className="effort-toggle" aria-expanded={effort} onClick={()=>setEffort(!effort)}><span>Effort mode</span><small>{supported?(thinking?'Thinking':'Fast'):unknown?'Not checked':'Unavailable'}</small>{effort?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>
      {effort&&(supported?<div role="group" aria-label="Effort mode"><button aria-pressed={!thinking} onClick={()=>onThinking(false)}>Fast{!thinking&&<Check size={14}/>}</button><button aria-pressed={!!thinking} onClick={()=>onThinking(true)}>Thinking{thinking&&<Check size={14}/>}</button></div>:<p className="form-note">{unknown?'Model capabilities have not been reported. Refresh models to check them.':'This model does not support a thinking control.'}</p>)}
     </div>}
    </>}

    {subView==='quants'&&<div className="model-quants-view">
     {quantsLoading?<p className="empty-note"><Loader2 size={15} className="spin"/> Loading quantizations…</p>:error?<p className="danger form-note">{error}</p>:ggufVariants.length>0?<>
      <p className="form-note">Select a quantization below to start downloading:</p>
      <div className="model-quants-list">
       {ggufVariants.map((file:any)=>{
        const sizeGiB=file.size?file.size/1024**3:null;
        const fits=budget==null||sizeGiB==null||sizeGiB<=budget;
        const isRec=file.name===recommendedQuant;
        return <button type="button" key={file.name} className={'model-quant-row'+(isRec?' recommended':'')} disabled={!!startingFile} onClick={()=>void startQuantDownload(file)}>
         <div className="model-quant-left">
          <strong>{extractQuantLabel(file.name)}</strong>
          <small>{file.name}</small>
         </div>
         <div className="model-quant-right">
          {isRec&&<span className="model-best-badge">Recommended</span>}
          {sizeGiB!=null&&<small>{sizeGiB.toFixed(2)} GB</small>}
          <span className={'model-compat-icon '+(fits?'compatible':'incompatible')} title={fits?'Compatible':'Exceeds budget'}>{fits?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}</span>
         </div>
        </button>;
       })}
      </div>
     </>:<p className="empty-note">No GGUF quantizations found for this model.</p>}
    </div>}

    {subView==='card'&&<div className="model-card-view">
     <div className="model-card-header">
      <ProviderLogo name={activeModel?.name} publisher={activeModel?.publisher??activeModel?.providerName}/>
      <div><strong>{activeModel?.name}</strong><small>{activeModel?.publisher??activeModel?.providerName??activeModel?.id}</small></div>
     </div>
     {quantsLoading&&<p className="empty-note"><Loader2 size={14} className="spin"/> Loading model card…</p>}
     {sourceInfo&&<div className="model-detail-grid">
      <div><span>Pipeline</span><strong>{sourceInfo.pipelineTag??'text-generation'}</strong></div>
      <div><span>Architecture</span><strong>{sourceInfo.ggufMeta?.architecture??'GGUF'}</strong></div>
      <div><span>Downloads</span><strong>{Number(sourceInfo.downloads??activeModel?.downloads??0).toLocaleString()}</strong></div>
      <div><span>License</span><strong>{sourceInfo.license?String(sourceInfo.license):'Not specified'}</strong></div>
     </div>}
     <div className="button-group" style={{justifyContent:'flex-end',marginTop:12}}>
      <button type="button" className="secondary-button" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}><Settings size={14}/>Run Setting</button>
      {/^[\w.-]+\/[\w.-]+$/.test(activeModel?.id??'')&&<button type="button" className="primary-button" onClick={()=>void openQuants(activeModel)}>View quantizations</button>}
     </div>
    </div>}
   </div>
  </>,document.body)}
 </div>;
}
