import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Archive,Check,Download,FilePlus,FileText,Folder,FolderInput,GitBranch,HardDrive,Info,Lock,MessageSquare,MoreHorizontal,Pencil,Pin,Plus,Trash2,Unlink,Upload,X} from 'lucide-react';
import {api,remove,save} from './api';
import {openConnectorAuthorization} from './ConnectorsView';

interface ProjectFile{
 id:string;
 name:string;
 size?:number;
 mediaType?:string;
 available:boolean;
 previewable?:boolean;
}

function formatRelative(value?:string|number){
 if(!value)return 'Just now';
 const ts=typeof value==='number'?value:Date.parse(value);
 if(!Number.isFinite(ts))return '';
 const diff=Math.max(0,Date.now()-ts);
 const mins=Math.floor(diff/60000);
 if(mins<1)return 'Just now';
 if(mins<60)return `${mins}m ago`;
 const hours=Math.floor(mins/60);
 if(hours<24)return `${hours} ${hours===1?'hour':'hours'} ago`;
 const days=Math.floor(hours/24);
 if(days<30)return `${days} ${days===1?'day':'days'} ago`;
 return new Date(ts).toLocaleDateString();
}

export function ProjectDetailView({
 project,conversations,composer,onBack,onRefresh,onOpenConversation,onOpenMemory,onOpenPlugin,onDeleted,onError
}:{
 project:any;
 conversations:any[];
 composer:ReactNode;
 onBack:()=>void;
 onRefresh:()=>Promise<any>;
 onOpenConversation:(id:string)=>void|Promise<void>;
 onOpenMemory:()=>void;
 onOpenPlugin?:(slug:string)=>void;
 onDeleted:()=>void;
 onError:(message:string)=>void;
}){
 const [files,setFiles]=useState<ProjectFile[]>([]);
 const [connectors,setConnectors]=useState<any[]>([]);
 const [uploading,setUploading]=useState(false);
 const pendingUpload=useRef<{projectId:string;files:File[];id:string}|undefined>(undefined);
 const [menuOpen,setMenuOpen]=useState(false);
 const [contextMenuOpen,setContextMenuOpen]=useState(false);
 const [instructionsModal,setInstructionsModal]=useState(false);
 const [instructionsDraft,setInstructionsDraft]=useState(project?.instructions??'');
 const [editingProject,setEditingProject]=useState(false);
 const [detailModal,setDetailModal]=useState(false);
 const [textModal,setTextModal]=useState(false);
 const [textTitle,setTextTitle]=useState('');
 const [textBody,setTextBody]=useState('');
 const [folderModal,setFolderModal]=useState(false);
 const [folderPathDraft,setFolderPathDraft]=useState('');
 const [nameDraft,setNameDraft]=useState(project?.name??'');
 const [descDraft,setDescDraft]=useState(project?.description??'');
 const [reposDraft,setReposDraft]=useState((project?.repositories??[]).join('\n'));
 const [saving,setSaving]=useState(false);
 const fileInput=useRef<HTMLInputElement>(null);
 const dirInput=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  setInstructionsDraft(project?.instructions??'');
  setNameDraft(project?.name??'');
  setDescDraft(project?.description??'');
  setReposDraft((project?.repositories??[]).join('\n'));
 },[project?.id,project?.instructions,project?.name,project?.description,project?.repositories]);

 const loadFiles=()=>{
  if(!project?.id)return;
  api<{files:ProjectFile[]}>('/projects/'+encodeURIComponent(project.id)+'/files')
   .then(res=>setFiles(res.files??[]))
   .catch(()=>{});
 };

 useEffect(()=>{
  loadFiles();
  api<any[]>('/connectors').then(list=>setConnectors(Array.isArray(list)?list:[])).catch(()=>{});
 },[project?.id]);

 useEffect(()=>{
  if(!menuOpen&&!contextMenuOpen)return;
  const close=(e:PointerEvent)=>{
   const el=e.target as Element;
   if(!el.closest('.project-detail-menu-wrap'))setMenuOpen(false);
   if(!el.closest('.project-context-menu-wrap'))setContextMenuOpen(false);
  };
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenuOpen(false);setContextMenuOpen(false);}};
  document.addEventListener('pointerdown',close);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};
 },[menuOpen,contextMenuOpen]);

 const projectChats=conversations.filter((c:any)=>!c.archived&&c.projectId===project.id);
 const repos:string[]=Array.isArray(project?.repositories)?project.repositories.filter(Boolean):[];

 const togglePin=async()=>{
  try{
   await save('projects',{...project,pinned:!project.pinned});
   await onRefresh();
  }catch(err){onError((err as Error).message);}
 };

 const toggleArchive=async()=>{
  try{
   await save('projects',{...project,archived:!project.archived});
   await onRefresh();
   if(!project.archived)onBack();
  }catch(err){onError((err as Error).message);}
 };

 const saveInstructions=async()=>{
  if(saving)return;
  setSaving(true);
  try{
   await save('projects',{...project,instructions:instructionsDraft});
   await onRefresh();
   setInstructionsModal(false);
  }catch(err){onError((err as Error).message);}
  finally{setSaving(false);}
 };

 const saveDetails=async()=>{
  if(saving||!nameDraft.trim())return;
  setSaving(true);
  try{
   await save('projects',{
    ...project,
    name:nameDraft.trim(),
    description:descDraft.trim(),
    instructions:instructionsDraft,
    repositories:reposDraft.split('\n').map((s:string)=>s.trim()).filter(Boolean).slice(0,8)
   });
   await onRefresh();
   setEditingProject(false);
  }catch(err){onError((err as Error).message);}
  finally{setSaving(false);}
 };

 const handleUpload=async(selected:File[])=>{
  if(!selected.length||uploading)return false;
  if(selected.length>8){
   onError('Select up to eight files at a time. None of the '+selected.length+' files were uploaded.');
   return false;
  }
  setUploading(true);
  try{
   const prior=pendingUpload.current;
   const retry=prior&&prior.projectId===project.id&&prior.files.length===selected.length&&selected.every((file,index)=>{
    const previous=prior.files[index];
    return file.name===previous.name&&file.size===previous.size&&file.type===previous.type&&file.lastModified===previous.lastModified;
   });
   const batch=retry&&prior?prior:{projectId:project.id,files:selected,id:crypto.randomUUID()};
   pendingUpload.current=batch;
   const form=new FormData();
   form.append('uploadId',batch.id);
   selected.forEach(file=>form.append('file',file));
   await api('/projects/'+encodeURIComponent(project.id)+'/files',{method:'POST',body:form});
   pendingUpload.current=undefined;
   loadFiles();
   try{await onRefresh();}catch{onError('Files saved. Reopen the project to refresh its file list.');}
   return true;
  }catch(err){
   const message=(err as Error).message;
   if((err as {status?:number}).status===409)pendingUpload.current=undefined;
   onError(message);
   return false;
  }
  finally{setUploading(false);}
 };

 const saveTextContent=async()=>{
  if(!textTitle.trim()||!textBody.trim()||uploading)return;
  const safeName=textTitle.trim().replace(/[\\/:*?"<>|]/g,'-')+(textTitle.trim().includes('.')?'':'.txt');
  const file=new File([textBody],safeName,{type:'text/plain',lastModified:0});
  if(!await handleUpload([file]))return;
  setTextTitle('');
  setTextBody('');
  setTextModal(false);
 };

 const addFolder=async(pathValue:string)=>{
  const trimmed=pathValue.trim();
  if(!trimmed)return;
  const next=[...new Set([...repos,trimmed])].slice(0,8);
  try{
   await save('projects',{...project,repositories:next});
   await onRefresh();
   setFolderPathDraft('');
   setFolderModal(false);
  }catch(err){onError((err as Error).message);}
 };

 const removeFolder=async(folder:string)=>{
  try{
   await save('projects',{...project,repositories:repos.filter(r=>r!==folder)});
   await onRefresh();
  }catch(err){onError((err as Error).message);}
 };

 const pickFolder=async()=>{
  setContextMenuOpen(false);
  if(typeof (window as any).showDirectoryPicker==='function'){
   try{
    const handle=await (window as any).showDirectoryPicker();
    if(handle?.name){await addFolder(handle.name);return;}
   }catch{}
  }
  setFolderPathDraft('');
  setFolderModal(true);
 };

 const detachFile=async(file:ProjectFile)=>{
  try{
   await api('/projects/'+encodeURIComponent(project.id)+'/files/'+encodeURIComponent(file.id),{method:'DELETE'});
   setFiles(prev=>prev.filter(f=>f.id!==file.id));
   await onRefresh();
  }catch(err){onError((err as Error).message);}
 };

 const deleteProject=async()=>{
  try{
   await remove('projects',project.id);
   await onRefresh();
   onDeleted();
  }catch(err){onError((err as Error).message);}
 };

 const connectedApps=connectors.filter((c:any)=>c.status==='connected'&&!['github','figma','google-drive','gdrive'].includes(String(c.id??c.slug??'').toLowerCase())&&!/^(github|figma|google drive|gdrive)$/i.test(String(c.name??'')));
 const isAppConnected=(needle:RegExp)=>connectors.some((c:any)=>c.status==='connected'&&needle.test(String(c.name??'')+' '+String(c.id??'')));
 const connectOrOpenApp=(slug:string,needle:RegExp)=>{
  setContextMenuOpen(false);
  const existing=connectors.find((c:any)=>needle.test(String(c.name??'')+' '+String(c.id??'')));
  if(existing&&existing.status!=='connected'&&existing.authorizationUrl){
   void openConnectorAuthorization(existing.authorizationUrl).catch(err=>onError((err as Error).message));
   return;
  }
  onOpenPlugin?.(slug);
 };

 return <div className="project-detail-page">
  <div className="project-detail-layout">
   <div className="project-detail-main">
    <div className="project-detail-header">
     <div className="project-detail-heading-copy">
      <h1>{project.name}</h1>
      <p className="project-detail-subtitle">{project.description?.trim()||project.instructions?.trim()||''}</p>
     </div>
     <div className="project-detail-actions">
      <button type="button" className={`icon-button ${project.pinned?'active':''}`} aria-label={project.pinned?'Unpin project':'Pin project'} title={project.pinned?'Unpin':'Pin'} onClick={()=>void togglePin()}>
       <Pin size={15}/>
      </button>
      <div className="project-detail-menu-wrap">
       <button type="button" className="icon-button" aria-label="Project options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={()=>setMenuOpen(o=>!o)}>
        <MoreHorizontal size={16}/>
       </button>
       {menuOpen&&<div className="conversation-menu project-detail-menu" role="menu">
        <button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);setEditingProject(true);}}><Pencil size={14}/><span>Edit</span></button>
        <button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);setDetailModal(true);}}><Info size={14}/><span>Detail</span></button>
        <button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);void toggleArchive();}}><Archive size={14}/><span>{project.archived?'Unarchive':'Archive'}</span></button>
        <button type="button" role="menuitem" className="danger" onClick={()=>{setMenuOpen(false);void deleteProject();}}><Trash2 size={14}/><span>Delete</span></button>
       </div>}
      </div>
     </div>
    </div>

    <div className="project-detail-composer">{composer}</div>

    {projectChats.length>0?<div className="project-detail-chats">
     <div className="project-detail-chats-head">Chats in this project</div>
     {projectChats.map(chat=><button type="button" className="project-chat-item" key={chat.id} onClick={()=>void onOpenConversation(chat.id)}>
      <MessageSquare size={15}/>
      <span>{chat.title||'New conversation'}</span>
      <small>{formatRelative(chat.updatedAt??chat.createdAt)}</small>
     </button>)}
    </div>:<div className="project-detail-empty">
     <MessageSquare size={19}/>
     <p>Horizon references the same knowledge every time you talk to it in this project.</p>
    </div>}
   </div>

   <aside className="project-knowledge-card" aria-label="Project knowledge">
    <section className="project-knowledge-section">
     <div className="project-knowledge-head">
      <strong>Instructions</strong>
      <button type="button" className="icon-button" aria-label="Set project instruction" title="Set project instruction" onClick={()=>{setInstructionsDraft(project.instructions??'');setInstructionsModal(true);}}><Plus size={15}/></button>
     </div>
     <p className="project-knowledge-copy">{project.instructions?.trim()||'Add instructions to tailor Horizon’s responses'}</p>
    </section>

    <section className="project-knowledge-section">
     <div className="project-knowledge-head">
      <strong>Memory</strong>
      <span className="project-memory-pill"><Lock size={11}/>{project.memoryScope==='project'?'Project':'Only you'}</span>
      <button type="button" className="project-view-memory" onClick={onOpenMemory}>View memory</button>
     </div>
     <p className="project-knowledge-copy">Project memory will show here after a few chats.</p>
    </section>

    <section className="project-knowledge-section project-context-section">
     <div className="project-knowledge-head">
      <strong>Context</strong>
      <div className="project-context-menu-wrap">
       <button type="button" className="icon-button" aria-label="Add context" aria-haspopup="menu" aria-expanded={contextMenuOpen} disabled={uploading} onClick={()=>setContextMenuOpen(o=>!o)}><Plus size={15}/></button>
       {contextMenuOpen&&<div className="conversation-menu project-context-menu" role="menu" aria-label="Add project context">
        <button type="button" role="menuitem" onClick={()=>{setContextMenuOpen(false);fileInput.current?.click();}}><Upload size={14}/><span>Upload from device (up to 8 files)</span></button>
        <button type="button" role="menuitem" onClick={()=>{setContextMenuOpen(false);setTextTitle('');setTextBody('');setTextModal(true);}}><FilePlus size={14}/><span>Add text content</span></button>
        <button type="button" role="menuitem" onClick={()=>void pickFolder()}><FolderInput size={14}/><span>Select folder</span></button>
        <div className="menu-divider"/>
        <button type="button" role="menuitem" onClick={()=>connectOrOpenApp('github',/github/i)}><GitBranch size={14}/><span>GitHub</span>{isAppConnected(/github/i)&&<Check size={13} className="menu-check"/>}</button>
        <button type="button" role="menuitem" onClick={()=>connectOrOpenApp('figma',/figma/i)}><FileText size={14}/><span>Figma</span>{isAppConnected(/figma/i)&&<Check size={13} className="menu-check"/>}</button>
        <button type="button" role="menuitem" onClick={()=>connectOrOpenApp('google-drive',/drive/i)}><HardDrive size={14}/><span>Google Drive</span>{isAppConnected(/drive/i)&&<Check size={13} className="menu-check"/>}</button>
        {connectedApps.map((app:any)=><button key={app.id} type="button" role="menuitem" onClick={()=>{setContextMenuOpen(false);onOpenPlugin?.(String(app.officialPluginId||app.id).toLowerCase());}}><Check size={14}/><span>{app.name}</span><small className="project-menu-badge">Connected</small></button>)}
       </div>}
      </div>
      <input ref={fileInput} hidden type="file" multiple onChange={e=>{const list=Array.from(e.target.files??[]);e.target.value='';void handleUpload(list);}}/>
      <input ref={dirInput} hidden type="file" {...({webkitdirectory:'',directory:''} as any)} onChange={e=>{const first=e.target.files?.[0] as any;const rel=first?.webkitRelativePath;e.target.value='';if(rel)void addFolder(rel.split('/')[0]);}}/>
     </div>

     {(files.length>0||repos.length>0)?<ul className="project-context-files">
      {repos.map(folder=><li key={'dir:'+folder}>
       <Folder size={14}/>
       <span>{folder}</span>
       <div className="project-context-file-actions">
        <button type="button" aria-label={'Remove folder '+folder} onClick={()=>void removeFolder(folder)}><Unlink size={13}/></button>
       </div>
      </li>)}
      {files.map(file=><li key={file.id}>
       <FileText size={14}/>
       <span>{file.name}</span>
       <div className="project-context-file-actions">
        {file.available&&<a href={'/api/files/'+encodeURIComponent(file.id)} download={file.name} aria-label={'Download '+file.name}><Download size={13}/></a>}
        <button type="button" aria-label={'Remove '+file.name} onClick={()=>void detachFile(file)}><Unlink size={13}/></button>
       </div>
      </li>)}
     </ul>:<div className="project-context-empty">
      <div className="project-context-docs" aria-hidden="true">
       <span>PDF</span><span>DOC</span><span>TXT</span>
      </div>
      <p>Add PDFs, documents, or other text to reference in this project.</p>
     </div>}
    </section>
   </aside>
  </div>

  {instructionsModal&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setInstructionsModal(false);}}>
   <form className="dialog project-instructions-dialog" role="dialog" aria-modal="true" aria-label="Set project instruction" onSubmit={e=>{e.preventDefault();void saveInstructions();}}>
    <div className="dialog-heading"><h2>Set project instruction</h2><button type="button" className="icon-button" onClick={()=>setInstructionsModal(false)}><X size={18}/></button></div>
    <p className="form-note">Provide Horizon with relevant instructions and information for chats within this project.</p>
    <textarea rows={10} autoFocus value={instructionsDraft} onChange={e=>setInstructionsDraft(e.target.value)} placeholder="Write instructions, tone, formatting rules, or background context for this project…"/>
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setInstructionsModal(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving?'Saving…':'Save instructions'}</button></div>
   </form>
  </div>}

  {textModal&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setTextModal(false);}}>
   <form className="dialog project-instructions-dialog" role="dialog" aria-modal="true" aria-label="Add text content" onSubmit={e=>{e.preventDefault();void saveTextContent();}}>
    <div className="dialog-heading"><h2>Add text content</h2><button type="button" className="icon-button" onClick={()=>setTextModal(false)}><X size={18}/></button></div>
    <label>Title<input autoFocus value={textTitle} onChange={e=>setTextTitle(e.target.value)} placeholder="e.g., Product specification" required/></label>
    <label>Content<textarea rows={9} value={textBody} onChange={e=>setTextBody(e.target.value)} placeholder="Paste notes, guidelines, or reference text…" required/></label>
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setTextModal(false)}>Cancel</button><button type="submit" className="primary-button" disabled={uploading||!textTitle.trim()||!textBody.trim()}>{uploading?'Adding…':'Add content'}</button></div>
   </form>
  </div>}

  {folderModal&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setFolderModal(false);}}>
   <form className="dialog project-dialog" role="dialog" aria-modal="true" aria-label="Select folder" onSubmit={e=>{e.preventDefault();void addFolder(folderPathDraft);}}>
    <div className="dialog-heading"><h2>Select folder</h2><button type="button" className="icon-button" onClick={()=>setFolderModal(false)}><X size={18}/></button></div>
    <label>Working folder path<div className="create-project-folder-row"><input autoFocus value={folderPathDraft} onChange={e=>setFolderPathDraft(e.target.value)} placeholder="Folder path or relative directory" required/><button type="button" className="secondary-button" onClick={()=>dirInput.current?.click()}><Folder size={14}/>Browse</button></div></label>
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setFolderModal(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!folderPathDraft.trim()}>Add folder</button></div>
   </form>
  </div>}

  {detailModal&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setDetailModal(false);}}>
   <div className="dialog project-dialog" role="dialog" aria-modal="true" aria-label="Project details">
    <div className="dialog-heading"><h2>Project details</h2><button type="button" className="icon-button" onClick={()=>setDetailModal(false)}><X size={18}/></button></div>
    <dl className="project-details-list">
     <div><dt>Name</dt><dd>{project.name}</dd></div>
     <div><dt>Description</dt><dd>{project.description?.trim()||'—'}</dd></div>
     <div><dt>Chats</dt><dd>{projectChats.length}</dd></div>
     <div><dt>Context files</dt><dd>{files.length}</dd></div>
     <div><dt>Folders</dt><dd>{repos.length?repos.join(', '):'Workspace root'}</dd></div>
     <div><dt>Updated</dt><dd>{project.updatedAt?new Date(project.updatedAt).toLocaleString():'—'}</dd></div>
    </dl>
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setDetailModal(false)}>Close</button><button type="button" className="primary-button" onClick={()=>{setDetailModal(false);setEditingProject(true);}}>Edit</button></div>
   </div>
  </div>}

  {editingProject&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setEditingProject(false);}}>
   <form className="dialog project-dialog" onSubmit={e=>{e.preventDefault();void saveDetails();}}>
    <div className="dialog-heading"><h2>Edit project</h2><button type="button" className="icon-button" onClick={()=>setEditingProject(false)}><X size={18}/></button></div>
    <label>Project name<input value={nameDraft} onChange={e=>setNameDraft(e.target.value)} required autoFocus/></label>
    <label>Description<input value={descDraft} onChange={e=>setDescDraft(e.target.value)} placeholder="Short description of this project"/></label>
    <label>Project instructions<textarea rows={4} value={instructionsDraft} onChange={e=>setInstructionsDraft(e.target.value)} placeholder="What should Horizon know about this project?"/></label>
    <label>Working folders<textarea rows={2} value={reposDraft} onChange={e=>setReposDraft(e.target.value)} placeholder="One folder per line"/></label>
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>setEditingProject(false)}>Cancel</button><button className="primary-button" disabled={saving||!nameDraft.trim()}>{saving?'Saving…':'Save'}</button></div>
   </form>
  </div>}
 </div>;
}
