import {createPortal} from 'react-dom';
import {useState,useEffect} from 'react';
import {ChevronDown,Search,Eye,Wrench,Compass,Cloud,ArrowLeft,Monitor,CheckCircle2,AlertTriangle,Star,MoreVertical,Settings,FileText,Loader2,Plus} from 'lucide-react';
import {api,shortModel} from '../app/api';
import {modelDisplayName} from './model-names';
import {ProviderLogo} from './ProviderLogo';
import {modelEffortLevels,modelReasoningEffort} from './model-effort';

const EFFORT_META:Record<string,{label:string;hint:string}>={
 none:{label:'None',hint:'Uses the model’s lowest thinking setting'},
 minimal:{label:'Minimal',hint:'A brief reasoning pass'},
 low:{label:'Low',hint:'For straightforward questions'},
 medium:{label:'Medium',hint:'Balances depth and speed'},
 high:{label:'High',hint:'For tasks with more steps'},
 xhigh:{label:'Extra high',hint:'Deeper reasoning for complex tasks'},
};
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
 const efforts=modelEffortLevels(selected);
 const supported=efforts.length>0;
 const activeEffort=modelReasoningEffort(efforts,reasoningEffort,thinking)??'none';
 const requestedEffort=reasoningEffort??(thinking?'medium':'none');
 const effortLabelFor=(level:string)=>{
  if(efforts.length===2&&efforts[0]==='none'&&efforts[1]==='high')return level==='none'?'Off':'On';
  return EFFORT_META[level]?.label??level;
 };

 useEffect(()=>{
  if(!open||!onRefresh)return;
  const timer=setInterval(()=>{void onRefresh();},10000);
  return()=>clearInterval(timer);
 },[open,onRefresh]);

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
   const files=[...(file.shards??[file.name]),...(projector?[projector]:[]),...(sourceInfo.resources??[])];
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

 const renderActionControls=(item:any,rowKey:string,isLocalOrCloud:boolean,compatNode?:any)=>{
  const fav=isFavorite(item.id);
  const menuOpen=menuFor===rowKey;
  return <div className="model-row-controls" onClick={e=>e.stopPropagation()}>
   {compatNode}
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
  const known=budget!=null&&item.estimatedWeightGiB!=null;
  const fits=known&&item.estimatedWeightGiB<=budget;
  const compatNode=known?<span className={'model-compat-icon '+(fits?'compatible':'incompatible')} title={fits?'Estimated to fit your system':'Exceeds system budget'}>{fits?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}</span>:null;
  return <div className="model-big-row" key={item.id} onClick={()=>void openQuants(item)}>
   <div className="model-big-info">
    <div className="model-big-title"><span className="model-name-inline"><ProviderLogo name={item.name} publisher={item.publisher} modelId={item.id} basePublisher={item.basePublisher}/><strong>{modelDisplayName(item.name)}</strong></span></div>
    <small>{item.publisher}{item.estimatedWeightGiB!=null?' · ~'+item.estimatedWeightGiB.toFixed(1)+' GiB':' · Unknown weight estimate'}</small>
   </div>
   {renderActionControls(item,'discover:'+item.id,false,compatNode)}
  </div>;
 };

 const ggufVariants=sourceInfo?.ggufFiles??[];
 const recommendedQuant=(ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget&&/q4_k_m/i.test(f.name))??ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget&&/q4/i.test(f.name))??ggufVariants.find((f:any)=>f.size&&budget!=null&&f.size/1024**3<=budget)??ggufVariants[0])?.name;

 return <div className="model-picker">
  <button className="model-trigger" aria-label="Select model" title={selected?modelDisplayName(selected.name)+(supported?' · '+effortLabelFor(activeEffort):''):undefined} disabled={disabled} aria-expanded={open} onClick={event=>{
   const rect=event.currentTarget.getBoundingClientRect();
   const spaceBelow=window.innerHeight-rect.bottom-16;
   const spaceAbove=rect.top-16;
   const above=spaceBelow<240&&spaceAbove>spaceBelow;
   const avail=Math.max(240,above?spaceAbove:spaceBelow);
   const width=Math.min(520,window.innerWidth-24);
   const height=Math.min(520,avail);
   setPosition({left:Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width)),...(above?{bottom:window.innerHeight-rect.top+8}:{top:rect.bottom+8}),width,height,maxHeight:avail});
   if(!open){
    setQuery('');setSubView('list');setMenuFor(null);
    const preferred=selected?.providerId?selected.providerId==='builtin'?'device':'cloud':(!localModels.length&&cloudModels.length?'cloud':'device');
    setTab(preferred);
    void onRefresh?.();
   }
   setOpen(!open);
  }}>
   <span className="model-name-badge">{selected&&<ProviderLogo name={selected.name} publisher={selected.providerName} modelId={selected.id}/>}<span className="model-name">{selected?modelDisplayName(selected.name):'Choose model'}</span>{supported&&efforts.length>0&&<span className="model-mode-label">{effortLabelFor(activeEffort)}</span>}<ChevronDown size={14}/></span>
  </button>

  {open&&createPortal(<>
   <div className="popover-dismiss model-dismiss" onClick={()=>{setMenuFor(null);setOpen(false);}}/>
   <div className="model-menu model-menu-big" style={position} onClick={()=>setMenuFor(null)}>
    {subView!=='list'&&<div className="popover-title">
     <div className="model-popover-title-left">
      <button type="button" className="icon-button" aria-label="Back" onClick={()=>setSubView('list')}><ArrowLeft size={16}/></button>
      <span>{subView==='quants'?`${activeModel?.name??'Model'} · Quantizations`:`${activeModel?.name??'Model'} · Model Card`}</span>
     </div>
    </div>}

    {subView==='list'&&<>
     <div className="model-icon-strip" role="group" aria-label="Model categories">
      {([
       {id:'favorites',label:'Favorites',icon:Star},
       {id:'device',label:'On-device',icon:Monitor},
       {id:'discover',label:'Discover',icon:Compass},
       {id:'cloud',label:'Cloud',icon:Cloud},
      ] as const).map(item=>{
       const Icon=item.icon;
       const active=tab===item.id;
       return <button key={item.id} type="button" className={'model-category-icon'+(active?' active':'')} aria-label={item.label} title={item.label} aria-pressed={active} onClick={()=>setTab(item.id)}><Icon size={16}/></button>;
      })}
     </div>

     <div className="model-search">
      <Search size={15}/>
      <input aria-label="Search models" placeholder={tab==='discover'?'Search downloadable models…':'Search models…'} value={query} onChange={event=>setQuery(event.target.value)}/>
      {tab==='cloud'&&<button type="button" className="icon-button model-search-cloud" aria-label="Add connection" title="Add connection" onClick={()=>{setOpen(false);onOpenSettings?.('models');}}><Cloud size={15}/></button>}
     </div>

     {error&&<p className="danger form-note">{error}</p>}

     <div key={tab} className="model-options model-big-list" role="listbox" aria-label="Models">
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

     {selected&&supported&&efforts.length>0&&(tab==='device'||tab==='cloud'||tab==='favorites')&&<div className="model-effort">
      <div className="effort-header">
       <div className="effort-title-group">
        <span className="effort-title">Thinking effort</span>
        {EFFORT_META[activeEffort]?.hint&&<span className="effort-hint">{EFFORT_META[activeEffort].hint}</span>}
       </div>
      </div>
      {requestedEffort!==activeEffort&&<small className="model-effort-description">This model applies {effortLabelFor(activeEffort)} when {effortLabelFor(requestedEffort)} is unavailable.</small>}
      {!efforts.includes('none')&&requestedEffort===activeEffort&&<small className="model-effort-description">This model always uses some reasoning.</small>}
      <div className={'effort-segmented'+(activeEffort==='none'?' is-off':'')} style={{gridTemplateColumns:`repeat(${efforts.length},minmax(0,1fr))`}} role="radiogroup" aria-label="Reasoning effort" onKeyDown={event=>{
       if(disabled||efforts.length<2)return;
       if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
       event.preventDefault();
       const idx=Math.max(0,efforts.indexOf(activeEffort));
       const next=event.key==='Home'?0:event.key==='End'?efforts.length-1:(idx+(event.key==='ArrowRight'?1:efforts.length-1))%efforts.length;
       event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[next]?.focus();
       onEffort(efforts[next]);
      }}>
       <span className="effort-thumb" aria-hidden="true" style={{width:`calc((100% - 6px) / ${efforts.length})`,transform:`translateX(${Math.max(0,efforts.indexOf(activeEffort))*100}%)`}}/>
       {efforts.map(level=>{
        const active=level===activeEffort;
        return <button key={level} type="button" role="radio" aria-checked={active} tabIndex={active?0:-1} className={'effort-segment'+(active?' active':'')+(active&&level==='none'?' off':'')} disabled={disabled} onClick={()=>onEffort(level)}>
         <span>{effortLabelFor(level)}</span>
        </button>;
       })}
      </div>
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
          <small>{file.name}{file.shards?.length?' · '+file.shards.length+' shards':''}</small>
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
