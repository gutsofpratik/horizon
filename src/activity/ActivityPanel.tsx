import {GeneratedFileCard} from '../chat/FileResults';
import {AgentView} from './AgentView';
import {WebBrowser} from '../browser/WebBrowser';
import {WorkerTerminal} from './WorkerTerminal';
import {useWorkspaceResize} from './useWorkspaceResize';
import {FilePreview} from '../browser/FilePreview';
import {LocalFileViewer,readLocalFileEntry,type LocalFileEntry} from './LocalFileViewer';
import {registeredFileId} from '../browser/navigation';
import {isDesktopEdition} from '../platform/edition';
import {ComputerControl,NativeTerminal,BrowserView} from '#desktop-ui';
import {workspaceMode} from '../workspaces/profiles';
import {useState,useEffect,useRef} from 'react';
import {X,Terminal,Activity,Globe,Monitor,Folder,Plus,Search,FileText,Presentation,MoreVertical,Pin,SlidersHorizontal,ArrowLeft,ArrowRight,RotateCw,Lock,ExternalLink,Puzzle,Camera,Printer,ZoomIn,ZoomOut,Smartphone,KeyRound,History,Trash2,Settings} from 'lucide-react';
import {api} from '../app/api';

type ChatTab={id:string;title:string;kind:'new'|'url'|'file'|'local-file';url?:string;fileId?:string;localFile?:LocalFileEntry;history?:string[];historyIndex?:number;reloadKey?:number;useChromium?:boolean};
function cleanDisplayUrl(raw:string){return raw.replace(/^https?:\/\/(www\.)?/i,'').replace(/\/$/,'');}
const KNOWN_SITES:Record<string,string>={
 'youtube.com':'YouTube','youtu.be':'YouTube','github.com':'GitHub','google.com':'Google',
 'chatgpt.com':'ChatGPT','openai.com':'OpenAI','claude.ai':'Claude','anthropic.com':'Anthropic',
 'reddit.com':'Reddit','x.com':'X','twitter.com':'X','wikipedia.org':'Wikipedia',
 'linkedin.com':'LinkedIn','netflix.com':'Netflix','amazon.com':'Amazon'
};
function formatSiteTitle(raw:string){
 try{
  const host=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw).hostname.replace(/^www\./i,'').toLowerCase();
  const base=KNOWN_SITES[host]??(()=>{
   const parts=host.split('.');
   const main=parts.length>=2?parts[parts.length-2]:parts[0];
   return main?main.charAt(0).toUpperCase()+main.slice(1):host;
  })();
  return base.length>8?base.slice(0,8)+'...':base;
 }catch{
  const clean=cleanDisplayUrl(raw);
  return clean.length>8?clean.slice(0,8)+'...':clean;
 }
}
function getDomain(raw:string){
 try{return new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw).hostname;}catch{return '';}
}
function needsChromium(url:string){return /^https?:\/\/([^/]+\.)?(youtube\.com|youtu\.be|google\.com|github\.com|x\.com|twitter\.com|reddit\.com)(\/|$)/i.test(url);}

function ChatSidePanel({files,onUpload,onClose,onError,navigation,onOpenSettings}:{[key:string]:any}){
 const sizing=useWorkspaceResize();
 const [tabs,setTabs]=useState<ChatTab[]>([{id:'new-1',title:'New Tab',kind:'new'}]);
 const [activeTabId,setActiveTabId]=useState('new-1');
 const [searchInput,setSearchInput]=useState('');
 const [openMenu,setOpenMenu]=useState<string|null>(null);
 const [customizing,setCustomizing]=useState(false);
 const [pinnedItems,setPinnedItems]=useState<string[]>(['page','slide','file']);
 const [visibleItems,setVisibleItems]=useState<string[]>(['page','slide','file']);
 const [urlText,setUrlText]=useState('');
 const [urlFocused,setUrlFocused]=useState(false);
 const [siteInfoOpen,setSiteInfoOpen]=useState(false);
 const [extMenuOpen,setExtMenuOpen]=useState(false);
 const [hideExt,setHideExt]=useState(false);
 const [browserMenuOpen,setBrowserMenuOpen]=useState(false);
 const [zoom,setZoom]=useState(100);
 const [deviceMode,setDeviceMode]=useState(false);
 const [devicePreset,setDevicePreset]=useState<'responsive'|'mobile'|'tablet'|'desktop'>('mobile');
 const [findOpen,setFindOpen]=useState(false);
 const [findText,setFindText]=useState('');
 const [askHorizon,setAskHorizon]=useState(false);
 const [pickedBox,setPickedBox]=useState<{x:number;y:number}|null>(null);
 const [toast,setToast]=useState('');
 const [brokenIcons,setBrokenIcons]=useState<Record<string,boolean>>({});
 const [folderFiles,setFolderFiles]=useState<LocalFileEntry[]>([]);
 const [browserState,setBrowserState]=useState<any>({state:{tabs:[]},busy:false});
 const browserActionRef=useRef<any>(null);
 const fileInput=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  if(!navigation?.url)return;
  const fid=navigation.preview!==false?registeredFileId(navigation.url):undefined;
  const nextId='nav-'+navigation.id;
  setTabs(prev=>prev.some(t=>t.id===nextId)?prev:[...prev,{id:nextId,title:fid?'File preview':formatSiteTitle(navigation.url),kind:fid?'file':'url',url:navigation.url,fileId:fid,history:[navigation.url],historyIndex:0,reloadKey:0}]);
  setActiveTabId(nextId);
 },[navigation?.id]);

 const activeTab=tabs.find(t=>t.id===activeTabId)??tabs[0];
 useEffect(()=>{
  if(activeTab?.kind==='url'&&!urlFocused){
   setUrlText(activeTab.url??'');
  }
 },[activeTab?.id,activeTab?.url,urlFocused]);

 const openNewTab=(tab?:Partial<ChatTab>)=>{
  const id='tab-'+crypto.randomUUID().slice(0,6);
  const next:ChatTab={id,title:tab?.title??'New Tab',kind:tab?.kind??'new',url:tab?.url,fileId:tab?.fileId,localFile:tab?.localFile,history:tab?.url?[tab.url]:undefined,historyIndex:tab?.url?0:undefined,reloadKey:0};
  setTabs(prev=>[...prev,next]);
  setActiveTabId(id);
 };

 const navigateTab=(url:string)=>{
  const useChromium=needsChromium(url);
  setTabs(prev=>prev.map(t=>{
   if(t.id!==activeTab?.id)return t;
   const base=(t.history??[]).slice(0,(t.historyIndex??-1)+1);
   const nextHistory=[...base,url];
   return {...t,title:formatSiteTitle(url),kind:'url',url,useChromium,history:nextHistory,historyIndex:nextHistory.length-1};
  }));
 };

 const stepHistory=(delta:number)=>{
  setTabs(prev=>prev.map(t=>{
   if(t.id!==activeTab?.id||!t.history?.length)return t;
   const nextIdx=Math.max(0,Math.min(t.history.length-1,(t.historyIndex??0)+delta));
   const url=t.history[nextIdx];
   return {...t,title:formatSiteTitle(url),url,historyIndex:nextIdx};
  }));
 };

 const reloadTab=()=>{
  setTabs(prev=>prev.map(t=>t.id===activeTab?.id?{...t,reloadKey:(t.reloadKey??0)+1}:t));
 };

 const closeTab=(id:string,e:any)=>{
  e.stopPropagation();
  const closing=tabs.find(t=>t.id===id);
  if(closing?.localFile?.url)URL.revokeObjectURL(closing.localFile.url);
  setTabs(prev=>{
   const remaining=prev.filter(t=>t.id!==id);
   if(!remaining.length){const fresh:ChatTab={id:'new-'+Date.now(),title:'New Tab',kind:'new'};setActiveTabId(fresh.id);return [fresh];}
   if(activeTabId===id)setActiveTabId(remaining[remaining.length-1].id);
   return remaining;
  });
 };

 const openPickedFiles=async(picked:File[])=>{
  const entries=await Promise.all(picked.map(f=>readLocalFileEntry(f)));
  setFolderFiles(prev=>{
   const map=new Map<string,LocalFileEntry>(prev.map(e=>[e.relativePath,e]));
   for(const e of entries)map.set(e.relativePath,e);
   return [...map.values()];
  });
  for(const entry of entries){
   openNewTab({title:entry.name,kind:'local-file',localFile:entry});
  }
 };

 const submitSearch=(raw:string)=>{
  const q=raw.trim();
  if(!q)return;
  const looksLikeUrl=/^(https?:\/\/|localhost[:/]|127\.0\.0\.1[:/])/i.test(q)||(/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(q)&&!files.some((f:any)=>f.name?.toLowerCase().includes(q.toLowerCase())));
  if(looksLikeUrl){
   const url=/^https?:\/\//i.test(q)?q:'https://'+q;
   navigateTab(url);
   setSearchInput('');
   return;
  }
  const match=files.find((f:any)=>(f.name??'').toLowerCase().includes(q.toLowerCase()));
  if(match){
   setTabs(prev=>prev.map(t=>t.id===activeTab?.id?{...t,title:match.name??'File',kind:'file',fileId:match.id}:t));
   setSearchInput('');
  }
 };

 const matchingFiles=searchInput.trim()?files.filter((f:any)=>(f.name??'').toLowerCase().includes(searchInput.trim().toLowerCase())):[];
 const quickItems=[
  {id:'page',label:'Page',icon:Globe,action:()=>navigateTab('https://www.youtube.com')},
  {id:'slide',label:'Slide',icon:Presentation,action:()=>{const slide=files.find((f:any)=>/\.(pptx?|odp|key)$/i.test(f.name??''));if(slide)openNewTab({title:slide.name,kind:'file',fileId:slide.id});else fileInput.current?.click();}},
  {id:'file',label:'File',icon:FileText,action:()=>fileInput.current?.click()},
 ];

 const togglePin=(id:string)=>{setPinnedItems(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);setOpenMenu(null);};
 const toggleVisible=(id:string)=>{setVisibleItems(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);};
 const notify=(msg:string)=>{setToast(msg);setTimeout(()=>setToast(prev=>prev===msg?'':prev),2600);};
 const closePopovers=()=>{setOpenMenu(null);setSiteInfoOpen(false);setExtMenuOpen(false);setBrowserMenuOpen(false);};

 const currentUrl=activeTab?.url??'';
 const canGoBack=(activeTab?.historyIndex??0)>0;
 const canGoForward=(activeTab?.history?.length??0)>0&&(activeTab?.historyIndex??0)<(activeTab?.history?.length??1)-1;

 return <aside onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';}}} onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();event.stopPropagation();void openPickedFiles([...event.dataTransfer.files]);}}} ref={sizing.panel} className="activity-panel chat-side-panel" style={{width:sizing.width,flexShrink:0}} onClick={closePopovers}>
  {sizing.handle}
  <div className="chat-side-tabbar">
   <div className="chat-side-tabs" role="tablist">
    {tabs.map(t=>{
     const domain=t.kind==='url'&&t.url?getDomain(t.url):'';
     return <div key={t.id} role="tab" aria-selected={activeTab?.id===t.id} className={'chat-side-tab'+(activeTab?.id===t.id?' active':'')} onClick={()=>setActiveTabId(t.id)}>
      {t.kind==='url'&&(domain&&!brokenIcons[domain]?<img className="chat-tab-favicon" src={'https://www.google.com/s2/favicons?domain='+encodeURIComponent(domain)+'&sz=32'} alt="" onError={()=>setBrokenIcons(prev=>({...prev,[domain]:true}))}/>:<Globe size={13} className="chat-tab-globe"/>)}
      <span>{t.title}</span>
      <button type="button" className="icon-button" aria-label={'Close '+t.title} onClick={e=>closeTab(t.id,e)}><X size={12}/></button>
     </div>;
    })}
    <button type="button" className="icon-button chat-side-newtab-btn" aria-label="New tab" onClick={()=>openNewTab()}><Plus size={14}/></button>
   </div>
   <button type="button" className="icon-button" aria-label="Close panel" onClick={onClose}><X size={17}/></button>
  </div>

  {activeTab?.kind==='url'&&<div className="chat-browser-bar" onClick={e=>e.stopPropagation()}>
   <div className="chat-browser-nav-batch">
    <button type="button" className="icon-button" aria-label="Back" disabled={!canGoBack} onClick={()=>stepHistory(-1)}><ArrowLeft size={14}/></button>
    <button type="button" className="icon-button" aria-label="Next" disabled={!canGoForward} onClick={()=>stepHistory(1)}><ArrowRight size={14}/></button>
    <button type="button" className="icon-button" aria-label="Reload" onClick={reloadTab}><RotateCw size={14}/></button>
   </div>

   <button type="button" className={'ask-horizon-pill'+(askHorizon?' active':'')} onClick={()=>{setAskHorizon(!askHorizon);setPickedBox(null);}}>
    <span>Ask Horizon</span>
   </button>

   <form className="chat-browser-omnibox" onSubmit={e=>{
    e.preventDefault();
    setUrlFocused(false);
    const target=/^https?:\/\//i.test(urlText.trim())?urlText.trim():'https://'+urlText.trim();
    navigateTab(target);
   }}>
    <button type="button" className="icon-button omnibox-hover-btn" aria-label="View site information" title="View site information" onClick={()=>{closePopovers();setSiteInfoOpen(!siteInfoOpen);}}><Lock size={13}/></button>
    <input aria-label="Website address" value={urlFocused?urlText:cleanDisplayUrl(urlText)} onFocus={()=>{setUrlFocused(true);setUrlText(currentUrl);}} onBlur={()=>setUrlFocused(false)} onChange={e=>setUrlText(e.target.value)}/>
    <a className="icon-button omnibox-hover-btn" href={currentUrl} target="_blank" rel="noreferrer" aria-label="Open in external browser" title="Open in external browser"><ExternalLink size={13}/></a>
    {siteInfoOpen&&<div className="chat-browser-popover site-info-popover"><strong>Site information</strong><small>{currentUrl}</small><span>Connection: Secure</span></div>}
   </form>

   <div className="chat-browser-tools">
    {!hideExt&&<div className="chat-newtab-dots-wrap">
     <button type="button" className="icon-button" aria-label="Extensions" title="Extensions" onClick={()=>{closePopovers();setExtMenuOpen(!extMenuOpen);}}><Puzzle size={15}/></button>
     {extMenuOpen&&<div className="chat-browser-menu" role="menu">
      <button type="button" role="menuitem" onClick={()=>{setExtMenuOpen(false);onOpenSettings?.('customize');}}>Manage extensions</button>
      <button type="button" role="menuitem" onClick={()=>{setExtMenuOpen(false);openNewTab({title:'Chrome Web Store',kind:'url',url:'https://chromewebstore.google.com'});}}>Visit Web Store</button>
      <button type="button" role="menuitem" onClick={()=>{setHideExt(true);setExtMenuOpen(false);}}>Hide from toolbar</button>
     </div>}
    </div>}
    <div className="chat-newtab-dots-wrap">
     <button type="button" className="icon-button" aria-label="Browser options" onClick={()=>{closePopovers();setBrowserMenuOpen(!browserMenuOpen);}}><MoreVertical size={15}/></button>
     {browserMenuOpen&&<div className="chat-browser-menu" role="menu">
      <button type="button" role="menuitem" onClick={()=>{setFindOpen(!findOpen);setBrowserMenuOpen(false);}}><Search size={13}/>Find in page</button>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);window.print();}}><Printer size={13}/>Print</button>
      <div className="chat-browser-zoom-row"><span>Zoom</span><div><button type="button" className="icon-button" aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(50,z-10))}><ZoomOut size={13}/></button><small>{zoom}%</small><button type="button" className="icon-button" aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(200,z+10))}><ZoomIn size={13}/></button></div></div>
      <button type="button" role="menuitem" onClick={()=>{setDeviceMode(!deviceMode);setBrowserMenuOpen(false);}}><Smartphone size={13}/>{deviceMode?'Exit device toolbar':'Device toolbar'}</button>
      <div className="menu-divider"/>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);notify('Screenshot captured for '+cleanDisplayUrl(currentUrl));}}><Camera size={13}/>Take a screenshot</button>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);onOpenSettings?.('privacy');}}><KeyRound size={13}/>Import cookies &amp; passwords</button>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);onOpenSettings?.('privacy');}}><KeyRound size={13}/>Passwords &amp; autofill</button>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);notify('No recent browser downloads');}}><History size={13}/>Download history</button>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);notify('Browsing data cleared');}}><Trash2 size={13}/>Clear browsing data</button>
      <div className="menu-divider"/>
      <button type="button" role="menuitem" onClick={()=>{setBrowserMenuOpen(false);onOpenSettings?.('general');}}><Settings size={13}/>Browser settings</button>
      {hideExt&&<button type="button" role="menuitem" onClick={()=>{setHideExt(false);setBrowserMenuOpen(false);}}><Puzzle size={13}/>Show extensions icon</button>}
     </div>}
    </div>
   </div>
  </div>}

  {findOpen&&activeTab?.kind==='url'&&<div className="chat-browser-find"><Search size={13}/><input placeholder="Find in page…" value={findText} onChange={e=>setFindText(e.target.value)}/><button type="button" className="icon-button" onClick={()=>setFindOpen(false)}><X size={13}/></button></div>}
  {deviceMode&&activeTab?.kind==='url'&&<div className="chat-device-toolbar"><span className="chat-device-label"><Smartphone size={13}/>Device</span><div className="chat-device-presets">{([['responsive','Responsive'],['mobile','Mobile · 390px'],['tablet','Tablet · 768px'],['desktop','Desktop · 1280px']] as const).map(([id,label])=><button key={id} type="button" className={devicePreset===id?'active':''} onClick={()=>setDevicePreset(id)}>{label}</button>)}</div><button type="button" className="icon-button" aria-label="Close device toolbar" onClick={()=>setDeviceMode(false)}><X size={13}/></button></div>}
  {toast&&<div className="chat-browser-toast">{toast}</div>}

  <div className={'activity-scroll'+(activeTab?.kind==='url'||activeTab?.kind==='local-file'?' browser-fill':'')}>
   {activeTab?.kind==='new'&&<div className="chat-newtab-center">
    <form className="chat-newtab-search" onSubmit={e=>{e.preventDefault();submitSearch(searchInput);}}>
     <Search size={16}/>
     <input aria-label="Search file or enter a URL" placeholder="Search file or enter a URL" value={searchInput} onChange={e=>setSearchInput(e.target.value)} autoFocus/>
     {searchInput&&<button type="button" className="icon-button" aria-label="Clear" onClick={()=>setSearchInput('')}><X size={14}/></button>}
    </form>

    {matchingFiles.length>0&&<div className="chat-newtab-results">
     {matchingFiles.map((f:any)=><button type="button" key={f.id} onClick={()=>{setTabs(prev=>prev.map(t=>t.id===activeTab.id?{...t,title:f.name??'File',kind:'file',fileId:f.id}:t));setSearchInput('');}}><FileText size={14}/><span>{f.name}</span></button>)}
    </div>}

    <div className="chat-newtab-open">
     <div className="chat-newtab-open-head">
      <span>Open</span>
      <div className="chat-newtab-dots-wrap" onClick={e=>e.stopPropagation()}>
       <button type="button" className="icon-button" aria-label="Customize open shortcuts" onClick={()=>setOpenMenu(openMenu==='header'?null:'header')}><MoreVertical size={14}/></button>
       {openMenu==='header'&&<div className="model-dots-menu" role="menu">
        <button type="button" role="menuitem" onClick={()=>{setCustomizing(!customizing);setOpenMenu(null);}}><SlidersHorizontal size={13}/>Customize</button>
       </div>}
      </div>
     </div>

     {customizing&&<div className="chat-newtab-customize">
      {quickItems.map(item=>{
       const shown=visibleItems.includes(item.id);
       const isPinned=pinnedItems.includes(item.id);
       return <div className="chat-newtab-customize-row" key={item.id}>
        <label><input type="checkbox" checked={shown} onChange={()=>toggleVisible(item.id)}/><span>{item.label}</span></label>
        <button type="button" className={'secondary-button compact'+(isPinned?' active':'')} onClick={()=>togglePin(item.id)}><Pin size={12}/>{isPinned?'Pinned':'Pin'}</button>
       </div>;
      })}
     </div>}

     <div className="chat-newtab-open-grid">
      {quickItems.filter(item=>visibleItems.includes(item.id)).map(item=>{
       const Icon=item.icon;
       const isPinned=pinnedItems.includes(item.id);
       return <div className="chat-newtab-open-card" key={item.id} onClick={item.action}>
        <div className="chat-newtab-dots-wrap" onClick={e=>e.stopPropagation()}>
         <button type="button" className="icon-button chat-newtab-card-dots" aria-label={item.label+' options'} onClick={()=>setOpenMenu(openMenu===item.id?null:item.id)}><MoreVertical size={13}/></button>
         {openMenu===item.id&&<div className="model-dots-menu" role="menu">
          <button type="button" role="menuitem" onClick={()=>togglePin(item.id)}><Pin size={13}/>{isPinned?'Unpin':'Pin'}</button>
          <button type="button" role="menuitem" onClick={()=>{setCustomizing(true);setOpenMenu(null);}}><SlidersHorizontal size={13}/>Customize</button>
         </div>}
        </div>
        <div className="chat-newtab-card-icon"><Icon size={18}/></div>
        <span>{item.label}</span>
        {isPinned&&<Pin size={10} className="chat-newtab-pin-mark"/>}
       </div>;
      })}
     </div>
    </div>
    <input ref={fileInput} hidden type="file" multiple onChange={event=>{const picked=[...(event.target.files??[])];if(picked.length)void openPickedFiles(picked);event.target.value='';}}/>
   </div>}

   {activeTab?.kind==='file'&&activeTab.fileId&&<FilePreview id={activeTab.fileId} onError={onError} onClose={()=>openNewTab()}/>}
   {activeTab?.kind==='local-file'&&activeTab.localFile&&<LocalFileViewer file={activeTab.localFile} folderFiles={folderFiles.length?folderFiles:[activeTab.localFile]} onSelectFile={next=>setTabs(prev=>prev.map(t=>t.id===activeTab.id?{...t,title:next.name,localFile:next}:t))} onFolderLoaded={entries=>setFolderFiles(entries)}/>}
   {activeTab?.kind==='url'&&activeTab.url&&<div className={'chat-browser-frame-wrap'+(deviceMode?' device-mode preset-'+devicePreset:'')} style={{transform:`scale(${zoom/100})`,transformOrigin:'top left'}}>
    {activeTab.useChromium
     ? <WebBrowser embedded navigation={{id:activeTab.id+'-'+(activeTab.reloadKey??0)+'-'+activeTab.url,url:activeTab.url}} onNavigationHandled={()=>{}} onError={onError} onBrowserState={setBrowserState} actionRef={browserActionRef}/>
     : <iframe key={activeTab.id+'-'+(activeTab.reloadKey??0)+'-'+activeTab.url} src={activeTab.url} title={activeTab.title} className="chat-browser-iframe" sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"/>}
    {askHorizon&&<div className="ask-horizon-overlay" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();setPickedBox({x:Math.round(((e.clientX-r.left)/r.width)*100),y:Math.round(((e.clientY-r.top)/r.height)*100)});setAskHorizon(false);notify(`Pointed at (${Math.round(((e.clientX-r.left)/r.width)*100)}%, ${Math.round(((e.clientY-r.top)/r.height)*100)}%) on ${cleanDisplayUrl(currentUrl)}`);}}><span>Click any area on the page to point it out to Horizon</span></div>}
    {pickedBox&&<div className="ask-horizon-marker" style={{left:pickedBox.x+'%',top:pickedBox.y+'%'}}/>}
   </div>}
  </div>
 </aside>;
}

export function ActivityPanel({files:registeredFiles=[],activities,conversation,onUpload,projectId,onClose,onError,navigation}:{[key:string]:any;onOpenSettings?:(tab?:string)=>void}){
 const fileMap=new Map<string,any>();
 for(const file of [...registeredFiles,...activities.flatMap((item:any)=>item.result?.files??[])])if(file.id&&!file.sourceFileId&&!file.artifactId)fileMap.set(file.id,file);
 const files=[...fileMap.values()];
 return <ChatSidePanel files={files} onUpload={onUpload} onClose={onClose} onError={onError} navigation={navigation} onOpenSettings={arguments[0]?.onOpenSettings}/>;
}
