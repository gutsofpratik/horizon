import {createPortal} from 'react-dom';
import {useState,useEffect} from 'react';
import {ChevronDown,Search,Eye,Wrench,RefreshCw,Compass,Cloud,ArrowLeft,Monitor,CheckCircle2,AlertTriangle,Star,MoreVertical,Settings,FileText,Loader2,Plus} from 'lucide-react';
import {api,shortModel} from '../app/api';
import {ProviderLogo} from './ProviderLogo';

const effortLevels=['none','low','medium','high'] as const;
const effortLabels=['None','Mild','Medium','High'] as const;
const effortHints=['Direct answer · fastest','Light reasoning budget','Balanced depth & speed','Maximum reasoning depth'] as const;
function modelDisplayName(name:string){
 const value=shortModel(name);
 const label=(value.split(/\s+·\s+/).at(-1)??value).split(/[\\/]/).at(-1)??value;
 return label.replace(/\.(?:gguf|ggml|safetensors|bin|pth|pt)$/i,'')
  .replace(/[-_. ](?:UD[-_. ]+)?(?:I?Q\d[A-Z0-9_]*|BF16|F16|F32|FP16|FP32|INT[48])(?:[-_. ]+(?:S|M|L|XL|XS|XXS|K|UD))*$/i,'')
  .replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()||'Select model';
}
const FAV_KEY='horizon.favoriteModels';
function loadFavorites():any[]{try{const raw=localStorage.getItem(FAV_KEY);return raw?JSON.parse(raw):[];}catch{return[];}}
function extractSizeLabel(name:string):string|null{const m=name.match(/(?:^|[-_ /])(\d+(?:\.\d+)?)\s*([bBmM])(?:[-_ /.]|$)/);return m?m[1]+m[2].toUpperCase():null;}
function extractQuantLabel(filename:string):string{const m=filename.match(/(Q\d+(?:_[A-Z0-9]+)*|IQ\d+(?:_[A-Z0-9]+)*|F16|F32|BF16)/i);return m?m[1].toUpperCase():filename;}

export function ModelPicker({models,model,providerId,onChange,onRefresh,thinking,reasoningEffort,onEffort,onOpenSettings,disabled=false}:{[key:string]:any}){
 const [open,setOpen]=useState(false);
 const [tab,setTab]=useState<'device'|'discover'|'favorites'|'cloud'>('device');
 const [subView,setSubView]=useState<'list'|'quants'|'card'>('list');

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
 const effortIndex=Math.max(0,effortLevels.indexOf(reasoningEffort??(thinking?'medium':'none')));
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
   <div className="model-big-info">
    <div className="model-big-title"><span className="model-name-inline"><ProviderLogo name={item.name} publisher={item.providerName} modelId={item.id}/><strong>{modelDisplayName(item.name)}</strong></span>{sizeBadge&&<span className="model-size-pill">{sizeBadge}</span>}{current&&<span className="model-selected-badge">Selected</span>}</div>
    <small>{item.providerName}</small>
    <span className="capabilities">{item.capabilities?.includes('thinking')&&<span>Thinking</span>}{item.capabilities?.includes('vision')&&<span><Eye size={11}/>Vision</span>}{item.capabilities?.includes('tools')&&<span><Wrench size={11}/>Tools</span>}</span>
   </div>
   {renderActionControls(item,item.providerId+':'+item.id,true)}
  </div>;
 };

 const renderDiscoverRow=(item:any)=>{
  const fits=budget==null||item.estimatedWeightGiB==null||item.estimatedWeightGiB<=budget;
  return <div className="model-big-row" key={item.id} onClick={()=>void openQuants(item)}>
   <div className="model-big-info">
    <div className="model-big-title"><span className="model-name-inline"><ProviderLogo name={item.name} publisher={item.publisher} modelId={item.id} basePublisher={item.basePublisher}/><strong>{modelDisplayName(item.name)}</strong></span><span className={'model-compat-icon '+(fits?'compatible':'incompatible')} title={fits?'Compatible with your system':'Exceeds system budget'}>{fits?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}</span></div>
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
   const spaceBelow=window.innerHeight-rect.bottom-16;
   const spaceAbove=rect.top-16;
   const above=spaceBelow<180&&spaceAbove>spaceBelow;
   const width=Math.min(360,window.innerWidth-24);
   setPosition({left:Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width)),...(above?{bottom:window.innerHeight-rect.top+8,maxHeight:Math.min(540,spaceAbove)}:{top:rect.bottom+8,maxHeight:Math.min(540,spaceBelow)}),width});
   if(!open){setQuery('');setSubView('list');setMenuFor(null);void onRefresh?.();}
   setOpen(!open);
  }}>
   <span className="model-name-badge">{selected&&<ProviderLogo name={selected.name} publisher={selected.providerName} modelId={selected.id}/>}<span className="model-name">{selected?modelDisplayName(selected.name):'Select model'}</span>{supported&&<span className="model-mode-label">{effortLabels[effortIndex]}</span>}<ChevronDown size={14}/></span>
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
      <button type="button" role="tab" aria-label="On-device" title="On-device" aria-selected={tab==='device'} onClick={()=>setTab('device')}><Monitor size={16}/></button>
      <button type="button" role="tab" aria-label="Discover" title="Discover" aria-selected={tab==='discover'} onClick={()=>setTab('discover')}><Compass size={16}/></button>
      <button type="button" role="tab" aria-label="Favorites" title="Favorites" aria-selected={tab==='favorites'} onClick={()=>setTab('favorites')}><Star size={16}/></button>
      <button type="button" role="tab" aria-label="Cloud" title="Cloud" aria-selected={tab==='cloud'} onClick={()=>setTab('cloud')}><Cloud size={16}/></button>
     </div>

     <div className="model-search-row">
      <label className="model-search"><Search size={15}/><input aria-label="Search models" placeholder={tab==='discover'?'Search downloadable models…':'Search models…'} value={query} onChange={event=>setQuery(event.target.value)} autoFocus/></label>
      {tab==='cloud'&&<button type="button" className="icon-button model-search-cloud" aria-label="Add connection" title="Add connection" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}><Cloud size={16}/></button>}
     </div>

     {error&&<p className="danger form-note">{error}</p>}

     <div className="model-options model-big-list" role="listbox" aria-label="Models">
      {tab==='device'&&<>
       {localModels.length>0?localModels.map(renderInstalledRow):<div className="model-empty-box"><p>No on-device models found.</p></div>}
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
       {cloudModels.length>0?cloudModels.map(renderInstalledRow):<div className="model-cloud-empty">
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

     {selected&&(tab==='device'||tab==='cloud')&&<div className="model-effort">
      <div className="effort-header">
       <span className="effort-title">Effort mode</span>
       <span className={'effort-status-pill'+(supported&&effortIndex>0?' active':'')}>{supported?effortLabels[effortIndex]:unknown?'Not checked':'Unavailable'}</span>
      </div>
      <div className="effort-segmented" role="radiogroup" aria-label="Reasoning effort">
       {effortLabels.map((label,index)=>{
        const active=supported&&index===effortIndex;
        return <button key={label} type="button" role="radio" aria-checked={active} aria-pressed={index===effortIndex} className={'effort-segment'+(active?' active':'')} disabled={!supported||disabled} onClick={()=>onEffort(effortLevels[index])}>
         <span className="effort-bars" aria-hidden="true">{[0,1,2].map(bar=><i key={bar} className={index>bar?'filled':''}/>)}</span>
         <span>{label}</span>
        </button>;
       })}
      </div>
      <p className="effort-note">{supported?effortHints[effortIndex]:unknown?'Refresh models to check reasoning support.':'This model does not report a reasoning control.'}</p>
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
      <div><span className="model-name-inline"><ProviderLogo name={activeModel?.name} publisher={activeModel?.publisher??activeModel?.providerName} modelId={activeModel?.id} basePublisher={activeModel?.basePublisher}/><strong>{modelDisplayName(activeModel?.name??'')}</strong></span><small>{activeModel?.publisher??activeModel?.providerName??activeModel?.id}</small></div>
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
