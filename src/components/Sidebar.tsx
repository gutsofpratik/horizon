import {WorkspaceSwitcher} from '../workspaces/WorkspaceHome';
import {workspaceMode} from '../workspaces/profiles';
import {ProfileAvatar} from '../app/ProfileGate';
import {useEffect,useState} from 'react';
import {Users,CalendarClock,Plus,Search,Folder,Shapes,SlidersHorizontal,PanelLeftClose,Settings,Pin,Trash2,Archive,ChevronDown,ChevronRight,Sparkles,Orbit,Leaf,Zap,Flower,Moon,Sun,Globe} from 'lucide-react';
import {Mark} from './Mark';
import {api} from '../app/api';
import {isDesktopEdition} from '../platform/edition';

const profileIcons:any={spark:Sparkles,planet:Globe,leaf:Leaf,bolt:Zap,flower:Flower,moon:Moon,sun:Sun,orbit:Orbit};
export function Sidebar({view,projects=[],conversations,selectedId,onView,onNew,onOpen,onSearch,onSettings,onProfiles,onToggle,onPin,onArchive,onDelete,userName,mode='chat',onMode,running,modeLocked}:{[key:string]:any}){
 const [profile,setProfile]=useState<any>(null);const [profileMenu,setProfileMenu]=useState(false);const [projectsOpen,setProjectsOpen]=useState(true);const [recentsOpen,setRecentsOpen]=useState(true);
 useEffect(()=>{if(!profileMenu)return;const close=(event:PointerEvent)=>{if(!(event.target as Element).closest(".sidebar-footer"))setProfileMenu(false);};const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setProfileMenu(false);};document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};},[profileMenu]);
 useEffect(()=>{let active=true;api('/profiles/status').then((value:any)=>{if(active)setProfile(value.profile??value.activeProfile);}).catch(()=>{});return()=>{active=false;};},[]);
 const allConversations=conversations.filter((chat:any)=>!chat.archived);
 conversations=allConversations.filter((chat:any)=>workspaceMode(chat.mode)===workspaceMode(mode));
 const ProfileIcon=profileIcons[profile?.avatar]??null;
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
   {projectsOpen&&<div className="sidebar-project-chats">{projects.map((project:any)=>{const chats=allConversations.filter((chat:any)=>chat.projectId===project.id);return <details key={project.id} open={chats.length>0}><summary><Folder size={13}/>{project.name}</summary>{chats.length?chats.map((chat:any)=><button key={chat.id} className={selectedId===chat.id?'active':''} onClick={()=>onOpen(chat.id)}>{chat.title||'New conversation'}</button>):<small>No chats yet</small>}</details>;})}</div>}
  </>}
  <button type="button" className="recents-label sidebar-recents-toggle" aria-expanded={recentsOpen} onClick={()=>setRecentsOpen(!recentsOpen)}>
   <span>Recents</span>
   {recentsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
  </button>
  {recentsOpen&&<div className="conversation-list">{conversations.length===0?<div className="history-empty">Your conversations will appear here.</div>:conversations.filter((conversation:any)=>!conversation.projectId).map((conversation:any)=><div className={`history-row ${selectedId===conversation.id?'active':''}`} key={conversation.id}><button className="history-name" onClick={()=>onOpen(conversation.id)}>{conversation.pinned&&<Pin size={12}/>}<span>{conversation.title||'New conversation'}</span></button><div className="history-actions"><button aria-label={`Pin ${conversation.title}`} onClick={()=>onPin(conversation)}><Pin size={12}/></button>{onArchive&&<button aria-label={`Archive ${conversation.title}`} onClick={()=>onArchive(conversation)}><Archive size={12}/></button>}<button aria-label={`Delete ${conversation.title}`} onClick={()=>onDelete(conversation)}><Trash2 size={12}/></button></div></div>)}</div>}
  <div className="sidebar-footer">{profileMenu&&<div className="profile-popover" role="menu" aria-label="Profile and settings"><div className="profile-menu-heading"><strong>{profile?.name??userName??'Your profile'}</strong></div>{isDesktopEdition&&<button role="menuitem" onClick={()=>{setProfileMenu(false);onProfiles();}}><Users size={16}/>Switch or manage profiles</button>}<button role="menuitem" onClick={()=>{setProfileMenu(false);onSettings();}}><Settings size={16}/>Settings</button></div>}<button className="profile" aria-label="Profile and settings" aria-haspopup="menu" aria-expanded={profileMenu} onClick={()=>setProfileMenu(!profileMenu)}><ProfileAvatar profile={profile??{name:userName}} size={32}/><span className="profile-label"><strong>{profile?.name??userName??'Your profile'}</strong><small>Personal</small></span></button></div>
 </aside>;
}
