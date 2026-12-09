import {WorkspaceSwitcher} from '../workspaces/WorkspaceHome';
import {workspaceMode} from '../workspaces/profiles';
import {ProfileAvatar} from '../app/ProfileGate';
import {MoveToSubmenu,RenameConversationDialog} from '../chat/ConversationMenu';
import {useEffect,useState} from 'react';
import {
 Users,CalendarClock,Plus,Search,Folder,Shapes,SlidersHorizontal,PanelLeftClose,Settings,
 Pin,Archive,ChevronDown,ChevronRight,MoreHorizontal,Pencil,MailCheck,GitFork,FolderInput
} from 'lucide-react';
import {api} from '../app/api';
import {isDesktopEdition} from '../platform/edition';

export function Sidebar({
 view,projects=[],conversations,selectedId,onView,onNew,onOpen,onSearch,onSettings,onProfiles,onToggle,
 onPin,onArchive,onDelete,onRename,onToggleUnread,onFork,onMoveToProject,userName,mode='chat',onMode,running,modeLocked
}:{[key:string]:any}){
 const [profile,setProfile]=useState<any>(null);
 const [profileMenu,setProfileMenu]=useState(false);
 const [projectsOpen,setProjectsOpen]=useState(true);
 const [recentsOpen,setRecentsOpen]=useState(true);
 const [contextRowId,setContextRowId]=useState<string|null>(null);
 const [menuId,setMenuId]=useState<string|null>(null);
 const [moveOpen,setMoveOpen]=useState(false);
 const [renaming,setRenaming]=useState<any>(null);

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

 useEffect(()=>{let active=true;api('/profiles/status').then((value:any)=>{if(active)setProfile(value.profile??value.activeProfile);}).catch(()=>{});return()=>{active=false;};},[]);

 const allConversations=conversations.filter((chat:any)=>!chat.archived);
 conversations=allConversations.filter((chat:any)=>workspaceMode(chat.mode)===workspaceMode(mode));

 const closeRowMenu=()=>{setContextRowId(null);setMenuId(null);setMoveOpen(false);};

 const renderRow=(conversation:any,compact=false)=>{
  const isContext=contextRowId===conversation.id||menuId===conversation.id;
  return <div
   className={`history-row ${selectedId===conversation.id?'active':''} ${isContext?'context-open':''} ${compact?'project-chat-row':''}`}
   key={conversation.id}
   onContextMenu={event=>{event.preventDefault();setContextRowId(conversation.id);setMenuId(null);setMoveOpen(false);}}
  >
   <button className="history-name" onClick={()=>{closeRowMenu();onOpen(conversation.id);}}>
    {conversation.unread&&<span className="unread-dot" aria-label="Unread"/>}
    {conversation.pinned&&<Pin size={12}/>}
    <span>{conversation.title||'New conversation'}</span>
   </button>
   <div className="history-actions">
    <button type="button" aria-label={`${conversation.pinned?'Unpin':'Pin'} ${conversation.title||'conversation'}`} onClick={event=>{event.stopPropagation();void onPin?.(conversation);closeRowMenu();}}><Pin size={12}/></button>
    <button type="button" aria-label={`More options for ${conversation.title||'conversation'}`} aria-haspopup="menu" aria-expanded={menuId===conversation.id} onClick={event=>{event.stopPropagation();setContextRowId(conversation.id);setMenuId(prev=>prev===conversation.id?null:conversation.id);setMoveOpen(false);}}><MoreHorizontal size={13}/></button>
   </div>
   {menuId===conversation.id&&<div className="conversation-menu sidebar-row-menu" role="menu" aria-label={`Options for ${conversation.title||'conversation'}`}>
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
   </div>}
  </div>;
 };

 return <aside className="sidebar">
  <div className="sidebar-brand"><button className="icon-button" aria-label="Hide sidebar" onClick={onToggle}><PanelLeftClose size={18}/></button><button className="brand openclaude-brand" aria-label="Horizon" onClick={onNew}>Horizon</button></div>
  <nav>
   {!modeLocked&&<WorkspaceSwitcher mode={mode} onChange={onMode} disabled={running}/>}
   <button className="sidebar-search" aria-label="Search conversations" onClick={onSearch}><Search size={14}/><span>Search</span><kbd>Ctrl K</kbd></button>
   <button className="new-chat nav-item" aria-label="New chat" onClick={onNew}><Plus size={18}/><span>New chat</span></button>
   <button className={`nav-item ${view==='artifacts'?'selected':''}`} onClick={()=>onView('artifacts')}><Shapes size={18}/>Artifacts</button>
   <button className={`nav-item ${view==='automations'?'selected':''}`} onClick={()=>onView('automations')}><CalendarClock size={18}/>Schedule</button>
   <button className={`nav-item ${view==='skills'?'selected':''}`} onClick={()=>onView('skills')}><SlidersHorizontal size={18}/>Customize</button>
   <button className={`nav-item ${view==='archive'?'selected':''}`} onClick={()=>onView('archive')}><Archive size={18}/>Archive chats</button>
  </nav>
  {workspaceMode(mode)!=='chat'&&<>
   <button type="button" className="recents-label sidebar-recents-toggle" aria-expanded={projectsOpen} onClick={()=>setProjectsOpen(!projectsOpen)}>
    <span>All projects</span>
    {projectsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
   </button>
   {projectsOpen&&<div className="sidebar-project-chats">{projects.map((project:any)=>{const chats=allConversations.filter((chat:any)=>chat.projectId===project.id);return <details key={project.id} open={chats.length>0}><summary><Folder size={13}/>{project.name}</summary>{chats.length?chats.map((chat:any)=>renderRow(chat,true)):<small>No chats yet</small>}</details>;})}</div>}
  </>}
  <button type="button" className="recents-label sidebar-recents-toggle" aria-expanded={recentsOpen} onClick={()=>setRecentsOpen(!recentsOpen)}>
   <span>Recents</span>
   {recentsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
  </button>
  {recentsOpen&&<div className="conversation-list">{conversations.length===0?<div className="history-empty">Your conversations will appear here.</div>:conversations.filter((conversation:any)=>!conversation.projectId).map((conversation:any)=>renderRow(conversation))}</div>}
  <div className="sidebar-footer">{profileMenu&&<div className="profile-popover" role="menu" aria-label="Profile and settings"><div className="profile-menu-heading"><strong>{profile?.name??userName??'Your profile'}</strong></div>{isDesktopEdition&&<button role="menuitem" onClick={()=>{setProfileMenu(false);onProfiles();}}><Users size={16}/>Switch or manage profiles</button>}<button role="menuitem" onClick={()=>{setProfileMenu(false);onSettings();}}><Settings size={16}/>Settings</button></div>}<button className="profile" aria-label="Profile and settings" aria-haspopup="menu" aria-expanded={profileMenu} onClick={()=>setProfileMenu(!profileMenu)}><ProfileAvatar profile={profile??{name:userName}} size={32}/><span className="profile-label"><strong>{profile?.name??userName??'Your profile'}</strong><small>Personal</small></span></button></div>
  {renaming&&<RenameConversationDialog initialTitle={renaming.title||'New conversation'} onSave={title=>void onRename?.(renaming,title)} onClose={()=>setRenaming(null)}/>}
 </aside>;
}
