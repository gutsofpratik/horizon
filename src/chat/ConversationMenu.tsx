import {appliedStyle,availableStyles} from '../../packages/contracts/src/response-styles';
import {CodeSettingsInspector} from './CodeSettingsInspector';
import {BranchExplorer} from './BranchExplorer';
import {SettingsDialog} from '../settings/SettingsDialog';
import {useRef,useState} from 'react';
import {
 Archive,CalendarPlus,ChevronDown,ChevronRight,Copy,Download,FileCode,FileJson,FileSpreadsheet,FileText,Folder,
 FolderInput,FolderOpen,GitFork,MailCheck,Minimize2,Pencil,Pin,Sparkles,Star,Trash2,Upload,X
} from 'lucide-react';

export function RenameConversationDialog({initialTitle,onSave,onClose}:{initialTitle:string;onSave:(title:string)=>void;onClose:()=>void}){
 const [title,setTitle]=useState(initialTitle);
 return <div className="modal-backdrop">
  <form className="dialog rename-dialog" onSubmit={event=>{event.preventDefault();if(title.trim()){onSave(title.trim());onClose();}}}>
   <div className="dialog-heading">
    <h2>Rename conversation</h2>
    <button type="button" aria-label="Close rename dialog" className="icon-button" onClick={onClose}><X size={18}/></button>
   </div>
   <label>Title<input aria-label="Conversation title" autoFocus value={title} maxLength={200} onChange={event=>setTitle(event.target.value)}/></label>
   <div className="button-group">
    <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
    <button className="primary-button" disabled={!title.trim()}>Save</button>
   </div>
  </form>
 </div>;
}

export function MoveToSubmenu({conversation,projects=[],onMoveToProject,onArchive,onDelete,onDone}:{conversation:any;projects:any[];onMoveToProject:(projectId:string|null)=>void;onArchive:()=>void;onDelete:()=>void;onDone:()=>void}){
 const [projectsOpen,setProjectsOpen]=useState(false);
 return <div className="menu-submenu" role="menu" aria-label="Move to">
  <div className="menu-sub-wrap" onMouseEnter={()=>setProjectsOpen(true)} onMouseLeave={()=>setProjectsOpen(false)}>
   <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={projectsOpen} onClick={()=>setProjectsOpen(open=>!open)}>
    <Folder size={14}/><span>Project</span><ChevronRight size={13} className="menu-chevron"/>
   </button>
   {projectsOpen&&<div className="menu-submenu menu-submenu-nested" role="menu" aria-label="Select project">
    {conversation.projectId&&<button type="button" role="menuitem" onClick={()=>{onMoveToProject(null);onDone();}}>Remove from project</button>}
    {projects.length===0&&!conversation.projectId&&<div className="menu-empty">No projects yet</div>}
    {projects.map((project:any)=><button type="button" role="menuitem" key={project.id} disabled={conversation.projectId===project.id} onClick={()=>{onMoveToProject(project.id);onDone();}}>
     <Folder size={13}/><span>{project.name}</span>
    </button>)}
   </div>}
  </div>
  <button type="button" role="menuitem" onClick={()=>{onArchive();onDone();}}><Archive size={14}/><span>{conversation.archived?'Unarchive':'Archive'}</span></button>
  <button type="button" role="menuitem" className="danger" onClick={()=>{onDelete();onDone();}}><Trash2 size={14}/><span>{conversation.incognito?'Delete':'Move to Trash'}</span></button>
 </div>;
}

export function ConversationMenu({
 conversation,projects=[],onRename,onRegenerateTitle,onPin,onToggleFavorite,onToggleUnread,
 onCompact,onFork,onMoveToProject,onCopyPlain,onCopyMarkdown,onCopySessionId,
 responseStyles,onUseStyle,onBranchView,onExportFormat,onAddScheduledTask,onOpenChatFolder,onUploadToChatFolder,onArchive,onDelete
}:any){
 const [open,setOpen]=useState(false);
 const [inspect,setInspect]=useState(false);
 const [sub,setSub]=useState<'move'|'copy'|'export'|null>(null);
 const [rename,setRename]=useState(false),[styling,setStyling]=useState(false),[exploring,setExploring]=useState(false),[styleBusy,setStyleBusy]=useState(false);
 const style=appliedStyle(responseStyles,conversation.responseStyleId);
 const selectedStyle=conversation.responseStyleId===style.id?style.id:'';
 const fileInput=useRef<HTMLInputElement>(null);
 const closeAll=()=>{setOpen(false);setSub(null);};

 return <div className="conversation-menu-wrap">
  {inspect&&<CodeSettingsInspector conversationId={conversation.id} onClose={()=>setInspect(false)}/>}
  {exploring&&<BranchExplorer chat={conversation.id} onClose={()=>setExploring(false)} onSwitch={onBranchView}/>}
  {styling&&<SettingsDialog title="Response style" onClose={()=>setStyling(false)}><label>Style for this chat<select value={selectedStyle} disabled={styleBusy} onChange={async event=>{const id=event.target.value||null;setStyleBusy(true);try{if(await onUseStyle(id))setStyling(false);}finally{setStyleBusy(false);}}}><option value="">Profile default · {appliedStyle(responseStyles).title}</option>{availableStyles(responseStyles).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label></SettingsDialog>}
  <input ref={fileInput} type="file" multiple hidden aria-label="Upload to chat folder" onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';if(files.length)void onUploadToChatFolder?.(files);}}/>
  <button className="conversation-title" aria-label="Conversation options" aria-expanded={open} onClick={()=>{setOpen(!open);setSub(null);}}>
   <span>{conversation.title}</span>
   {conversation.favorite&&<Star size={12} className="title-fav-icon"/>}
   <ChevronDown size={14}/>
  </button>
  {open&&<>
   <button className="popover-dismiss" aria-label="Close conversation options" onClick={closeAll}/>
   <div className="conversation-menu" role="menu">
    <button type="button" role="menuitem" onClick={()=>{setRename(true);closeAll();}}><Pencil size={15}/><span>Rename</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onRegenerateTitle?.();closeAll();}}><Sparkles size={15}/><span>Regenerate title</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onPin?.();closeAll();}}><Pin size={15}/><span>{conversation.pinned?'Unpin':'Pin'}</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onToggleFavorite?.();closeAll();}}><Star size={15}/><span>{conversation.favorite?'Remove from favorite':'Add to favorite'}</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onToggleUnread?.();closeAll();}}><MailCheck size={15}/><span>{conversation.unread?'Mark as read':'Mark as unread'}</span></button>
    {onUseStyle&&<button type="button" role="menuitem" onClick={()=>{setStyling(true);closeAll();}}><Sparkles size={15}/><span>Response style · {style.title}</span></button>}
    <button type="button" role="menuitem" onClick={()=>{void onCompact?.();closeAll();}}><Minimize2 size={15}/><span>Compact conversation</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onFork?.();closeAll();}}><GitFork size={15}/><span>Fork chat</span></button>
    {conversation.mode==='code'&&<button type="button" role="menuitem" onClick={()=>{setInspect(true);closeAll();}}><FileCode size={15}/><span>Code chat settings</span></button>}
    {onBranchView&&<button type="button" role="menuitem" onClick={()=>{setExploring(true);closeAll();}}><GitFork size={15}/><span>Compare branches</span></button>}

    <div className="menu-sub-wrap" onMouseEnter={()=>setSub('move')} onMouseLeave={()=>setSub(s=>s==='move'?null:s)}>
     <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub==='move'} onClick={()=>setSub(s=>s==='move'?null:'move')}>
      <FolderInput size={15}/><span>Move to</span><ChevronRight size={14} className="menu-chevron"/>
     </button>
     {sub==='move'&&<MoveToSubmenu conversation={conversation} projects={projects} onMoveToProject={(pid)=>void onMoveToProject?.(pid)} onArchive={()=>void onArchive?.()} onDelete={()=>void onDelete?.()} onDone={closeAll}/>}
    </div>

    <div className="menu-divider"/>

    <button type="button" role="menuitem" onClick={()=>{void onCopyPlain?.();closeAll();}}><Copy size={15}/><span>Copy</span></button>
    <div className="menu-sub-wrap" onMouseEnter={()=>setSub('copy')} onMouseLeave={()=>setSub(s=>s==='copy'?null:s)}>
     <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub==='copy'} onClick={()=>setSub(s=>s==='copy'?null:'copy')}>
      <Copy size={15}/><span>Copy as</span><ChevronRight size={14} className="menu-chevron"/>
     </button>
     {sub==='copy'&&<div className="menu-submenu" role="menu" aria-label="Copy as">
      <button type="button" role="menuitem" onClick={()=>{void onCopyMarkdown?.();closeAll();}}><FileText size={14}/><span>Copy as Markdown</span></button>
      <button type="button" role="menuitem" onClick={()=>{void onCopySessionId?.();closeAll();}}><FileCode size={14}/><span>Copy session ID</span></button>
     </div>}
    </div>

    <div className="menu-sub-wrap" onMouseEnter={()=>setSub('export')} onMouseLeave={()=>setSub(s=>s==='export'?null:s)}>
     <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub==='export'} onClick={()=>setSub(s=>s==='export'?null:'export')}>
      <Download size={15}/><span>Export</span><ChevronRight size={14} className="menu-chevron"/>
     </button>
     {sub==='export'&&<div className="menu-submenu" role="menu" aria-label="Export">
      <button type="button" role="menuitem" onClick={()=>{void onExportFormat?.('json');closeAll();}}><FileJson size={14}/><span>Export as JSON</span></button>
      <button type="button" role="menuitem" onClick={()=>{void onExportFormat?.('csv');closeAll();}}><FileSpreadsheet size={14}/><span>CSV</span></button>
      <button type="button" role="menuitem" onClick={()=>{void onExportFormat?.('md');closeAll();}}><FileText size={14}/><span>Markdown</span></button>
      <button type="button" role="menuitem" onClick={()=>{void onExportFormat?.('html');closeAll();}}><FileCode size={14}/><span>HTML</span></button>
      <button type="button" role="menuitem" onClick={()=>{void onExportFormat?.('pdf');closeAll();}}><FileText size={14}/><span>PDF</span></button>
     </div>}
    </div>

    <div className="menu-divider"/>

    <button type="button" role="menuitem" onClick={()=>{onAddScheduledTask?.();closeAll();}}><CalendarPlus size={15}/><span>Add scheduled task</span></button>
    <button type="button" role="menuitem" onClick={()=>{void onOpenChatFolder?.();closeAll();}}><FolderOpen size={15}/><span>Open chat folder</span></button>
    <button type="button" role="menuitem" onClick={()=>{fileInput.current?.click();closeAll();}}><Upload size={15}/><span>Upload to chat folder</span></button>

    <div className="menu-divider"/>

    <button type="button" role="menuitem" onClick={()=>{void onArchive?.();closeAll();}}><Archive size={15}/><span>{conversation.archived?'Unarchive':'Archive'}</span></button>
    <button type="button" role="menuitem" className="danger" onClick={()=>{void onDelete?.();closeAll();}}><Trash2 size={15}/><span>{conversation.incognito?'Delete':'Move to Trash'}</span></button>
   </div>
  </>}
  {rename&&<RenameConversationDialog initialTitle={conversation.title} onSave={title=>void onRename?.(title)} onClose={()=>setRename(false)}/>}
 </div>;
}
