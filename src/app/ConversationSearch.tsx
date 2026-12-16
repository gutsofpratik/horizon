import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarClock,CheckSquare,Folder,MessageSquare,MoreHorizontal,Plus,Shapes,X} from 'lucide-react';
import {api} from './api';

type SearchTab='all'|'artifacts'|'chats'|'projects'|'sessions'|'tasks'|'scheduled';

const SEARCH_TABS:{id:SearchTab;label:string}[]=[
 {id:'all',label:'All'},
 {id:'artifacts',label:'Artifacts'},
 {id:'chats',label:'Chats'},
 {id:'projects',label:'Projects'},
 {id:'sessions',label:'Sessions'},
 {id:'tasks',label:'Tasks'},
 {id:'scheduled',label:'Scheduled'},
];

interface SearchItem{
 key:string;
 kind:SearchTab;
 id:string;
 title:string;
 subtitle?:string;
 anchor?:string;
 onSelect:()=>void;
}

export function ConversationSearch({
 projects=[],conversations=[],artifacts=[],onOpen,onOpenProject,onOpenArtifact,onNavigate,onNewChat,onClose
}:{
 projects:any[];
 conversations?:any[];
 artifacts?:any[];
 onOpen:(id:string,anchor?:string)=>void;
 onOpenProject?:(project:any)=>void;
 onOpenArtifact?:(artifact:any)=>void;
 onNavigate?:(view:string)=>void;
 onNewChat?:()=>void;
 onClose:()=>void;
}){
 const [query,setQuery]=useState('');
 const [tab,setTab]=useState<SearchTab>('all');
 const [chatHits,setChatHits]=useState<any[]|null>(null);
 const [automations,setAutomations]=useState<any[]>([]);
 const [activeIdx,setActiveIdx]=useState(0);
 const inputRef=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  api<any[]>('/entities/automations').then(list=>setAutomations(Array.isArray(list)?list:[])).catch(()=>{});
 },[]);

 useEffect(()=>{
  if(!query.trim()){setChatHits(null);return;}
  let active=true;
  const timer=setTimeout(()=>{
   const params=new URLSearchParams({q:query.trim(),archive:'all'});
   api<{results:any[]}>('/conversation-search?'+params)
    .then(res=>{if(active)setChatHits(res.results??[]);})
    .catch(()=>{if(active)setChatHits([]);});
  },140);
  return()=>{active=false;clearTimeout(timer);};
 },[query]);

 const q=query.trim().toLowerCase();

 const items=useMemo<SearchItem[]>(()=>{
  const list:SearchItem[]=[];
  const want=(k:SearchTab)=>tab==='all'||tab===k;

  if(want('chats')||want('sessions')){
   if(q&&chatHits){
    for(const hit of chatHits){
     list.push({
      key:'chat:'+hit.id+':'+(hit.messageId??''),
      kind:'chats',
      id:hit.id,
      title:hit.title||'New conversation',
      subtitle:hit.excerpt||(hit.date?new Date(hit.date).toLocaleDateString():undefined),
      anchor:hit.messageId,
      onSelect:()=>onOpen(hit.id,hit.messageId),
     });
    }
   }else{
    for(const chat of conversations){
     if(chat.archived)continue;
     if(tab==='sessions'&&chat.mode!=='code')continue;
     const title=String(chat.title||'New conversation');
     if(q&&!title.toLowerCase().includes(q))continue;
     list.push({
      key:'chat:'+chat.id,
      kind:tab==='sessions'?'sessions':'chats',
      id:chat.id,
      title,
      onSelect:()=>onOpen(chat.id),
     });
    }
   }
  }

  if(want('projects')){
   for(const proj of projects){
    if(proj.archived)continue;
    const text=(String(proj.name??'')+' '+String(proj.description??'')).toLowerCase();
    if(q&&!text.includes(q))continue;
    list.push({
     key:'project:'+proj.id,
     kind:'projects',
     id:proj.id,
     title:proj.name||'Untitled project',
     subtitle:proj.description||undefined,
     onSelect:()=>onOpenProject?.(proj),
    });
   }
  }

  if(want('artifacts')){
   for(const art of artifacts){
    const title=String(art.title||'Untitled artifact');
    if(q&&!title.toLowerCase().includes(q))continue;
    list.push({
     key:'artifact:'+art.id,
     kind:'artifacts',
     id:art.id,
     title,
     subtitle:art.type||undefined,
     onSelect:()=>onOpenArtifact?.(art),
    });
   }
  }

  if(want('tasks')||want('scheduled')){
   for(const job of automations){
    const title=String(job.name||job.prompt||'Scheduled task');
    if(q&&!title.toLowerCase().includes(q))continue;
    list.push({
     key:'task:'+job.id,
     kind:want('scheduled')?'scheduled':'tasks',
     id:job.id,
     title,
     onSelect:()=>{if(job.conversationId)onOpen(job.conversationId);else onNavigate?.('automations');},
    });
   }
  }

  return list.slice(0,20);
 },[tab,q,chatHits,conversations,projects,artifacts,automations,onOpen,onOpenProject,onOpenArtifact,onNavigate]);

 useEffect(()=>{setActiveIdx(0);},[tab,q]);

 const renderIcon=(kind:SearchTab)=>{
  if(kind==='projects')return <Folder size={15}/>;
  if(kind==='artifacts')return <Shapes size={15}/>;
  if(kind==='tasks')return <CheckSquare size={15}/>;
  if(kind==='scheduled')return <CalendarClock size={15}/>;
  return <MessageSquare size={15}/>;
 };

 const onKeyDown=(e:React.KeyboardEvent)=>{
  if(e.key==='Escape'){e.preventDefault();onClose();return;}
  if(e.key==='ArrowDown'){e.preventDefault();setActiveIdx(i=>Math.min(items.length-1,i+1));return;}
  if(e.key==='ArrowUp'){e.preventDefault();setActiveIdx(i=>Math.max(0,i-1));return;}
  if(e.key==='Enter'&&items[activeIdx]){e.preventDefault();items[activeIdx].onSelect();onClose();return;}
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!query){
   e.preventDefault();
   const idx=SEARCH_TABS.findIndex(t=>t.id===tab);
   const next=SEARCH_TABS[(idx+(e.key==='ArrowRight'?1:-1)+SEARCH_TABS.length)%SEARCH_TABS.length];
   setTab(next.id);
  }
 };

 return <div className="modal-backdrop search-modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="dialog search-command-dialog" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKeyDown}>
   <div className="search-command-top">
    <input ref={inputRef} autoFocus aria-label="Search" placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={200}/>
    <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={16}/></button>
   </div>
   <div className="search-command-tabs" role="tablist" aria-label="Search categories">
    {SEARCH_TABS.map(item=><button key={item.id} type="button" role="tab" aria-selected={tab===item.id} className={tab===item.id?'active':''} onClick={()=>setTab(item.id)}>{item.label}</button>)}
   </div>
   <div className="search-command-body">
    <div className="search-command-section">{q?'Results':'Recents'}</div>
    {items.length>0?<div className="search-command-list">
     {items.map((item,idx)=><button type="button" key={item.key} className={`search-command-row ${idx===activeIdx?'active':''}`} onMouseEnter={()=>setActiveIdx(idx)} onClick={()=>{item.onSelect();onClose();}}>
      {renderIcon(item.kind)}
      <span className="search-command-row-text">
       <strong>{item.title}</strong>
       {item.subtitle&&<small>{item.subtitle}</small>}
      </span>
      <MoreHorizontal size={14} className="search-command-row-dots"/>
     </button>)}
    </div>:<div className="search-command-empty">No matching results.</div>}
    <div className="search-command-section search-command-actions-head">Actions</div>
    <button type="button" className="search-command-row" onClick={()=>{onClose();onNewChat?.();}}>
     <Plus size={15}/>
     <span className="search-command-row-text"><strong>New chat</strong></span>
    </button>
   </div>
   <div className="search-command-footer">
    <span>Close <kbd>Esc</kbd></span>
    <span>Change type <kbd>←</kbd> <kbd>→</kbd></span>
    <span>Open <kbd>↵</kbd></span>
   </div>
  </div>
 </div>;
}
