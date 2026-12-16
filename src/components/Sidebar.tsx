import {WorkspaceSwitcher} from '../workspaces/WorkspaceHome';
import {workspaceMode} from '../workspaces/profiles';
import {ProfileAvatar} from '../app/ProfileGate';
import {MoveToSubmenu,RenameConversationDialog} from '../chat/ConversationMenu';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {
 Users,CalendarClock,Plus,Search,Folder,Shapes,SlidersHorizontal,PanelLeftClose,Settings,
 Pin,Archive,ChevronDown,ChevronRight,MoreHorizontal,Pencil,MailCheck,GitFork,FolderInput,Command,Trash2,Blocks,Check,X
} from 'lucide-react';
import {api} from '../app/api';
import {isDesktopEdition} from '../platform/edition';

export function Sidebar({
 view,projects=[],conversations,selectedId,onView,onNew,onNewProject,onOpen,onSearch,onCommands,onSettings,onProfiles,onToggle,
 onPin,onArchive,onDelete,onRename,onToggleUnread,onFork,onMoveToProject,userName,mode='chat',onMode,running,modeLocked
}:{[key:string]:any}){
 const [profile,setProfile]=useState<any>(null);
 const [profileMenu,setProfileMenu]=useState(false);
 const [projectsOpen,setProjectsOpen]=useState(true);
 const [recentsOpen,setRecentsOpen]=useState(true);
 const [contextRowId,setContextRowId]=useState<string|null>(null);
 const [menuId,setMenuId]=useState<string|null>(null);
 const [menuAnchor,setMenuAnchor]=useState<{left:number;top:number;bottom:number}|null>(null);
 const [moveOpen,setMoveOpen]=useState(false);
 const [renaming,setRenaming]=useState<any>(null);
 const [moreOpen,setMoreOpen]=useState(false);
 const [customizeOpen,setCustomizeOpen]=useState(false);
 const [filterOpen,setFilterOpen]=useState(false);
 const [filterSub,setFilterSub]=useState<'group'|'sort'|null>(null);
 const FILTER_KEY='horizon.chatFilter';
 const [chatFilter,setChatFilter]=useState<{groupBy:'date'|'unread'|'custom'|'none';sortBy:'name'|'created'|'activity'}>(()=>{
  try{const raw=localStorage.getItem(FILTER_KEY);return raw?{groupBy:'none',sortBy:'activity',...JSON.parse(raw)}:{groupBy:'none',sortBy:'activity'};}catch{return{groupBy:'none',sortBy:'activity'};}
 });
 const updateFilter=(patch:Partial<typeof chatFilter>)=>setChatFilter(prev=>{const next={...prev,...patch};try{localStorage.setItem(FILTER_KEY,JSON.stringify(next));}catch{}return next;});
 const SIDEBAR_KEY='horizon.sidebarVisibility';
 const defaultVisible={projects:true,artifacts:true,store:true,recents:true};
 const [visibleItems,setVisibleItems]=useState<Record<string,boolean>>(()=>{
  try{const raw=localStorage.getItem(SIDEBAR_KEY);return raw?{...defaultVisible,...JSON.parse(raw)}:defaultVisible;}catch{return defaultVisible;}
 });
 const toggleSidebarItem=(key:string)=>setVisibleItems(prev=>{const next={...prev,[key]:!prev[key]};try{localStorage.setItem(SIDEBAR_KEY,JSON.stringify(next));}catch{}return next;});

 useEffect(()=>{if(!moreOpen)return;const close=(event:PointerEvent)=>{if(!(event.target as Element).closest('.sidebar-more-wrap'))setMoreOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMoreOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[moreOpen]);
 useEffect(()=>{if(!filterOpen)return;const close=(event:PointerEvent)=>{if(!(event.target as Element).closest('.sidebar-filter-wrap'))setFilterOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setFilterOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[filterOpen]);

 useEffect(()=>{if(!profileMenu)return;const close=(event:PointerEvent)=>{if(!(event.target as Element).closest(".sidebar-footer"))setProfileMenu(false);};const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setProfileMenu(false);};document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};},[profileMenu]);

 useEffect(()=>{
  if(!contextRowId&&!menuId)return;
  const close=(event:PointerEvent)=>{
   const target=event.target as Element|null;
   if(target?.closest('.sidebar-row-menu')||target?.closest('.history-actions'))return;
   setContextRowId(null);setMenuId(null);setMoveOpen(false);
  };
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setContextRowId(null);setMenuId(null);setMoveOpen(false);}};
  document.addEventListener('pointerdown',close);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};
 },[contextRowId,menuId]);

 useEffect(()=>{
  let active=true;
  const load=()=>void api('/profiles/status').then((value:any)=>{if(active)setProfile(value.profile??value.activeProfile);}).catch(()=>{});
  load();
  window.addEventListener('horizon:profile-changed',load);
  return()=>{active=false;window.removeEventListener('horizon:profile-changed',load);};
 },[]);

 const allConversations=conversations.filter((chat:any)=>!chat.archived);
 conversations=allConversations.filter((chat:any)=>workspaceMode(chat.mode)===workspaceMode(mode));

 const closeRowMenu=()=>{setContextRowId(null);setMenuId(null);setMenuAnchor(null);setMoveOpen(false);};
 useEffect(()=>{
  if(!menuId)return;
  const onDown=(e:MouseEvent)=>{if(!(e.target as HTMLElement|null)?.closest?.('.sidebar-row-menu,.history-actions'))closeRowMenu();};
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')closeRowMenu();};
  document.addEventListener('pointerdown',onDown);
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('pointerdown',onDown);document.removeEventListener('keydown',onKey);};
 },[menuId]);
 const navItems=[
  {key:'projects',label:'Projects',viewKey:'projects',icon:Folder},
  {key:'artifacts',label:'Your library',viewKey:'artifacts',icon:Shapes},
  {key:'store',label:'Plugins',viewKey:'plugins',icon:Blocks}
 ];

 const sortedChats=(list:any[])=>[...list].sort((a,b)=>{
  if(chatFilter.sortBy==='name')return String(a.title||'New conversation').localeCompare(String(b.title||'New conversation'));
  if(chatFilter.sortBy==='created')return Number(b.createdAt??b.updatedAt??0)-Number(a.createdAt??a.updatedAt??0);
  return Number(b.updatedAt??b.createdAt??0)-Number(a.updatedAt??a.createdAt??0);
 });

 const groupedChats=(list:any[])=>{
  const ordered=sortedChats(list);
  if(chatFilter.groupBy==='none')return [{label:'',items:ordered}];
  const buckets=new Map<string,any[]>();
  const add=(label:string,item:any)=>{const arr=buckets.get(label)??[];arr.push(item);buckets.set(label,arr);};
  const now=new Date();const startToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const startYesterday=startToday-86400000;const startWeek=startToday-6*86400000;
  for(const item of ordered){
   if(chatFilter.groupBy==='unread')add(item.unread?'Unread':'Read',item);
   else if(chatFilter.groupBy==='custom')add(item.pinned?'Pinned':'Other',item);
   else{
    const ts=Number(item.updatedAt??item.createdAt??0);
    if(ts>=startToday)add('Today',item);
    else if(ts>=startYesterday)add('Yesterday',item);
    else if(ts>=startWeek)add('Previous 7 days',item);
    else add('Older',item);
   }
  }
  return [...buckets.entries()].map(([label,items])=>({label,items}));
 };

 const renderRow=(conversation:any,compact=false)=>{
  const isContext=contextRowId===conversation.id||menuId===conversation.id;
  return <div
   className={`history-row ${selectedId===conversation.id?'active':''} ${isContext?'context-open':''} ${compact?'project-chat-row':''}`}
   key={conversation.id}
   onContextMenu={event=>{event.preventDefault();setContextRowId(conversation.id);setMenuId(null);setMoveOpen(false);}}
  >
   <button className="history-name" onClick={()=>{closeRowMenu();onOpen(conversation.id);}}>
    <span className={`history-dot ${conversation.unread?'unread':''}`} aria-hidden="true"/>
    <span className="history-title">{conversation.title||'New conversation'}</span>
   </button>
   <div className="history-actions">
    <button type="button" aria-label={`More options for ${conversation.title||'conversation'}`} aria-haspopup="menu" aria-expanded={menuId===conversation.id} onClick={event=>{event.stopPropagation();const r=(event.currentTarget.closest('.history-row')??event.currentTarget).getBoundingClientRect();setContextRowId(conversation.id);setMenuAnchor({left:r.left,top:r.top,bottom:r.bottom});setMenuId(prev=>prev===conversation.id?null:conversation.id);setMoveOpen(false);}}><MoreHorizontal size={14}/></button>
   </div>
   {menuId===conversation.id&&menuAnchor&&createPortal(<div className="conversation-menu sidebar-row-menu" role="menu" aria-label={`Options for ${conversation.title||'conversation'}`} style={{position:'fixed',left:Math.max(8,menuAnchor.left),...(menuAnchor.bottom+230>window.innerHeight?{bottom:Math.max(8,window.innerHeight-menuAnchor.top+4),top:'auto'}:{top:menuAnchor.bottom+4})}}>
    <button type="button" role="menuitem" onClick={()=>{setRenaming(conversation);closeRowMenu();}}><Pencil size={14}/><span>Rename</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onPin?.(conversation);closeRowMenu();}}><Pin size={14}/><span>{conversation.pinned?'Unpin':'Pin'}</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onToggleUnread?.(conversation);closeRowMenu();}}><MailCheck size={14}/><span>{conversation.unread?'Mark as read':'Mark as unread'}</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onFork?.(conversation);closeRowMenu();}}><GitFork size={14}/><span>Fork chat</span></button>
    <div className="menu-sub-wrap" onMouseEnter={()=>setMoveOpen(true)} onMouseLeave={()=>setMoveOpen(false)}>
     <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={moveOpen} onClick={()=>setMoveOpen(o=>!o)}>
      <FolderInput size={14}/><span>Move to</span><ChevronRight size={13} className="menu-chevron"/>
     </button>
     {moveOpen&&<MoveToSubmenu conversation={conversation} projects={projects} onMoveToProject={(pid)=>void onMoveToProject?.(conversation,pid)} onArchive={()=>void onArchive?.(conversation)} onDelete={()=>void onDelete?.(conversation)} onDone={closeRowMenu}/>}
    </div>
   </div>,document.body)}
  </div>;
 };

 return <aside className="sidebar">
  <div className="sidebar-brand">
   <button type="button" className="icon-button" aria-label="Hide sidebar" onClick={onToggle}><PanelLeftClose size={18}/></button>
   <button className="brand openclaude-brand" aria-label="Horizon" onClick={onNew}>Horizon</button>
  </div>
  <nav>
   {!modeLocked&&<WorkspaceSwitcher mode={mode} onChange={onMode} disabled={running}/>}
   <button className="new-chat nav-item" aria-label="New" onClick={onNew}><Plus size={16}/><span>New</span></button>
   <button className="sidebar-search" onClick={onSearch}><Search size={15}/><span>Search</span><kbd>Ctrl+K</kbd></button>
   {navItems.filter(item=>visibleItems[item.key]!==false).map(item=>{const Icon=item.icon;const isSelected=view===item.viewKey||(item.viewKey==='plugins'&&(view==='skills'||view==='directory'))||(item.viewKey==='projects'&&view==='project');if(item.key==='projects')return <div key={item.key} className="nav-item-wrap"><button className={`nav-item ${isSelected?'selected':''}`} onClick={()=>onView(item.viewKey)}><Icon size={16}/><span>{item.label}</span></button><button type="button" className="nav-item-plus" aria-label="New project" title="New project" onClick={e=>{e.stopPropagation();onNewProject?.();}}><Plus size={14}/></button></div>;return <button key={item.key} className={`nav-item ${isSelected?'selected':''}`} onClick={()=>onView(item.viewKey)}><Icon size={16}/>{item.label}</button>;})}
   <div className="sidebar-more-wrap">
    <button type="button" className={`nav-item ${moreOpen?'selected':''}`} aria-haspopup="menu" aria-expanded={moreOpen} onClick={()=>setMoreOpen(o=>!o)}><MoreHorizontal size={18}/><span>More</span></button>
    {moreOpen&&<div className="conversation-menu sidebar-more-menu" role="menu" aria-label="More navigation">
     {navItems.filter(item=>visibleItems[item.key]===false).map(item=>{const Icon=item.icon;return <button key={item.key} type="button" role="menuitem" onClick={()=>{setMoreOpen(false);onView(item.viewKey);}}><Icon size={14}/><span>{item.label}</span></button>;})}
     <button type="button" role="menuitem" onClick={()=>{setMoreOpen(false);onView('automations');}}><CalendarClock size={14}/><span>Schedule</span></button>
     <button type="button" role="menuitem" onClick={()=>{setMoreOpen(false);onView('archive');}}><Archive size={14}/><span>Archive</span></button>
     <button type="button" role="menuitem" onClick={()=>{setMoreOpen(false);onView('trash');}}><Trash2 size={14}/><span>Trash</span></button>
     <button type="button" role="menuitem" onClick={()=>{setMoreOpen(false);setCustomizeOpen(true);}}><SlidersHorizontal size={14}/><span>Customize</span></button>
    </div>}
   </div>
  </nav>
  {workspaceMode(mode)!=='chat'&&<>
   <button type="button" className="recents-label sidebar-recents-toggle" aria-expanded={projectsOpen} onClick={()=>setProjectsOpen(!projectsOpen)}>
    <span>All projects</span>
    {projectsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
   </button>
   {projectsOpen&&<div className="sidebar-project-chats">{projects.map((project:any)=>{const chats=allConversations.filter((chat:any)=>chat.projectId===project.id);return <details key={project.id} open={chats.length>0}><summary><Folder size={13}/>{project.name}</summary>{chats.length?chats.map((chat:any)=>renderRow(chat,true)):<small>No chats yet</small>}</details>;})}</div>}
  </>}
  {visibleItems.recents!==false&&<>
   <div className="sidebar-recents-header">
    <button type="button" className="recents-label sidebar-recents-toggle" aria-expanded={recentsOpen} onClick={()=>setRecentsOpen(!recentsOpen)}>
     <span>Chat and task</span>
     {recentsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
    </button>
    <div className="sidebar-filter-wrap">
     <button type="button" className="icon-button sidebar-filter-btn" aria-label="Filter and sort chats" aria-haspopup="menu" aria-expanded={filterOpen} onClick={()=>{setFilterOpen(o=>!o);setFilterSub(null);}}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
       <line x1="1.5" y1="3.5" x2="12.5" y2="3.5"/>
       <line x1="3.5" y1="7" x2="10.5" y2="7"/>
       <line x1="5.2" y1="10.5" x2="8.8" y2="10.5"/>
      </svg>
     </button>
     {filterOpen&&<div className="conversation-menu sidebar-filter-menu" role="menu" aria-label="Filter and sort">
      <div className="menu-sub-wrap" onMouseEnter={()=>setFilterSub('group')} onMouseLeave={()=>setFilterSub(null)}>
       <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={filterSub==='group'} onClick={()=>setFilterSub(s=>s==='group'?null:'group')}>
        <span>Group By</span><ChevronRight size={13} className="menu-chevron"/>
       </button>
       {filterSub==='group'&&<div className="menu-submenu" role="menu" aria-label="Group By">
        {([['date','Date'],['unread','Unread state'],['custom','Custom group'],['none','None']] as const).map(([val,label])=><button key={val} type="button" role="menuitemradio" aria-checked={chatFilter.groupBy===val} onClick={()=>{updateFilter({groupBy:val});setFilterOpen(false);setFilterSub(null);}}><span>{label}</span>{chatFilter.groupBy===val&&<Check size={13} className="menu-check"/>}</button>)}
       </div>}
      </div>
      <div className="menu-sub-wrap" onMouseEnter={()=>setFilterSub('sort')} onMouseLeave={()=>setFilterSub(null)}>
       <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={filterSub==='sort'} onClick={()=>setFilterSub(s=>s==='sort'?null:'sort')}>
        <span>Sort By</span><ChevronRight size={13} className="menu-chevron"/>
       </button>
       {filterSub==='sort'&&<div className="menu-submenu" role="menu" aria-label="Sort By">
        {([['name','Name'],['created','Date created'],['activity','Last activity']] as const).map(([val,label])=><button key={val} type="button" role="menuitemradio" aria-checked={chatFilter.sortBy===val} onClick={()=>{updateFilter({sortBy:val});setFilterOpen(false);setFilterSub(null);}}><span>{label}</span>{chatFilter.sortBy===val&&<Check size={13} className="menu-check"/>}</button>)}
       </div>}
      </div>
     </div>}
    </div>
   </div>
   {recentsOpen&&<div className="conversation-list">{conversations.length===0?<div className="history-empty">Your chats will appear here.</div>:groupedChats(conversations.filter((conversation:any)=>!conversation.projectId)).map(group=><div key={group.label||'all'}>{group.label&&<div className="history-group">{group.label}</div>}{group.items.map((conversation:any)=>renderRow(conversation))}</div>)}</div>}
  </>}
  {(()=>{const accountName=String(profile?.name??'').trim()||String(userName??'').trim()||'Horizon';return <div className="sidebar-footer">{profileMenu&&<div className="profile-popover" role="menu" aria-label="Profile and settings"><div className="profile-menu-heading"><strong>{accountName}</strong></div>{isDesktopEdition&&<button role="menuitem" onClick={()=>{setProfileMenu(false);onProfiles();}}><Users size={16}/>Switch or manage profiles</button>}<button role="menuitem" onClick={()=>{setProfileMenu(false);onCommands?.();}}><Command size={16}/>Horizon commands</button><button role="menuitem" onClick={()=>{setProfileMenu(false);onSettings();}}><Settings size={16}/>Settings</button></div>}<button className="profile" aria-label="Profile and settings" aria-haspopup="menu" aria-expanded={profileMenu} onClick={()=>setProfileMenu(!profileMenu)}><ProfileAvatar profile={profile??{name:accountName}} size={28}/><span className="profile-label"><strong>{accountName}</strong><small>Personal</small></span><Settings size={16}/></button></div>;})()}
  {customizeOpen&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setCustomizeOpen(false);}}>
   <div className="dialog sidebar-customize-dialog" role="dialog" aria-modal="true" aria-label="Customize sidebar">
    <div className="dialog-heading"><h2>Customize sidebar</h2><button type="button" className="icon-button" aria-label="Close" onClick={()=>setCustomizeOpen(false)}><X size={18}/></button></div>
    <p className="form-note">Choose which sections stay visible in your sidebar.</p>
    <div className="sidebar-customize-list">
     {([
      ['projects','Projects'],
      ['artifacts','Your library'],
      ['store','Plugins'],
      ['recents','Chat and task'],
     ] as const).map(([key,label])=><label className="checkbox-label" key={key}><span>{label}</span><input type="checkbox" checked={visibleItems[key]!==false} onChange={()=>toggleSidebarItem(key)}/></label>)}
    </div>
   </div>
  </div>}
  {renaming&&<RenameConversationDialog initialTitle={renaming.title||'New conversation'} onSave={title=>void onRename?.(renaming,title)} onClose={()=>setRenaming(null)}/>}
 </aside>;
}
