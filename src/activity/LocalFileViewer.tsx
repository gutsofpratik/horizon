import {Component,useState,useEffect,useRef,type ReactNode} from 'react';
import {Code2,Eye,ChevronDown,Folder,FileText,Search,Terminal,FolderOpen,Download} from 'lucide-react';
import {Markdown} from '../components/Markdown';
import {api} from '../app/api';
import {isOfficeFile,parseOfficeFile,type OfficePreviewData} from './officePreview';

function AppIcon({id}:{id:string}){
 if(id==='vscode')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M17.5 2.5L21 4.2v15.6l-3.5 1.7-8.8-8.1L4.6 16.6 3 15.8V8.2l1.6-.8 4.1 3.2 8.8-8.1z" fill="#007ACC"/></svg>;
 if(id==='antigravity')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6366f1" strokeWidth="2"><circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)"/></svg>;
 if(id==='cursor')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M12 2l9 5v10l-9 5-9-5V7l9-5z" fill="#111"/><path d="M12 6l5 6-5 6V6z" fill="#fff"/></svg>;
 if(id==='windsurf')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#0ea5e9" strokeWidth="2.2"><path d="M4 15c4-6 8-6 12 0M6 10c3-4 6-4 9 0"/></svg>;
 if(id==='zed')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#f59e0b" strokeWidth="2.2"><path d="M5 6h14L5 18h14"/></svg>;
 if(id==='sublime')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M5 8l14-4v4L5 12V8zm0 6l14-4v4L5 18v-4z" fill="#ff9800"/></svg>;
 if(id==='wsl')return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#eab308" strokeWidth="1.9"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l3 3-3 3M12 15h5"/></svg>;
 return <Terminal size={14}/>;
}

export type LocalFileEntry={name:string;folder:string;relativePath:string;type:string;size:number;url:string;text?:string;office?:OfficePreviewData};

function isMarkdown(name:string){return /\.(md|markdown)$/i.test(name)||/^readme$/i.test(name.replace(/\.[^.]+$/,''));}
function isHtml(name:string){return /\.html?$/i.test(name);}
function isTextFile(name:string,type:string){return /^text\/|json|javascript|typescript|xml|svg/i.test(type)||/\.(txt|md|markdown|html?|json|js|jsx|ts|tsx|py|css|scss|csv|tsv|log|yaml|yml|xml|ini|toml|sh|sql)$/i.test(name);}

class MarkdownBoundary extends Component<{fallback:string;children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidUpdate(prevProps:{fallback:string}){if(prevProps.fallback!==this.props.fallback&&this.state.failed)this.setState({failed:false});}
 render(){return this.state.failed?<pre className="chat-local-file-pre">{this.props.fallback}</pre>:this.props.children;}
}

export async function readLocalFileEntry(file:File,fallbackFolder='Local Files'):Promise<LocalFileEntry>{
 const rel=(file as any).webkitRelativePath as string|undefined;
 const parts=rel?rel.split('/').filter(Boolean):[];
 const folder=parts.length>1?parts.slice(0,-1).join('/'):fallbackFolder;
 const text=isTextFile(file.name,file.type)?await file.text():undefined;
 const office=isOfficeFile(file.name)?await parseOfficeFile(file):undefined;
 return {name:file.name,folder,relativePath:rel||file.name,type:file.type,size:file.size,url:URL.createObjectURL(file),text,office};
}

function OfficePreviewView({data}:{data:OfficePreviewData}){
 const [sheetIndex,setSheetIndex]=useState(0);
 if(data.kind==='error')return <div className="chat-local-file-view"><p className="empty-note">{data.message}</p></div>;
 if(data.kind==='document'){
  return <div className="office-doc-preview">
   {data.paragraphs.map((p,i)=>p.heading?<h3 key={i}>{p.text}</h3>:<p key={i}>{p.text}</p>)}
   {data.tables.map((tbl,ti)=><div className="table-scroll" key={ti}><table><tbody>{tbl.map((row,ri)=><tr key={ri}>{row.map((cell,ci)=>ri===0?<th key={ci}>{cell}</th>:<td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div>)}
   {!data.paragraphs.length&&!data.tables.length&&<p className="empty-note">Empty document.</p>}
  </div>;
 }
 if(data.kind==='spreadsheet'){
  const sheet=data.sheets[sheetIndex]??data.sheets[0];
  return <div className="office-sheet-preview">
   {data.sheets.length>1&&<div className="office-sheet-tabs">{data.sheets.map((s,i)=><button type="button" key={s.name} className={i===sheetIndex?'active':''} onClick={()=>setSheetIndex(i)}>{s.name}</button>)}</div>}
   {sheet?<div className="office-sheet-scroll"><table><tbody>{sheet.rows.map((row,ri)=><tr key={ri}>{row.map((cell,ci)=>ri===0?<th key={ci}>{cell}</th>:<td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div>:<p className="empty-note">Empty spreadsheet.</p>}
  </div>;
 }
 return <div className="office-slides-preview">
  {data.slides.map(slide=><article className="office-slide-card" key={slide.index}><header>Slide {slide.index}</header><div>{slide.lines.length?slide.lines.map((line,i)=>i===0?<h4 key={i}>{line}</h4>:<p key={i}>{line}</p>):<small className="empty-note">No text on slide</small>}</div></article>)}
  {!data.slides.length&&<p className="empty-note">No slides found.</p>}
 </div>;
}

export function LocalFileViewer({file,folderFiles,onSelectFile,onFolderLoaded}:{file:LocalFileEntry;folderFiles:LocalFileEntry[];onSelectFile:(f:LocalFileEntry)=>void;onFolderLoaded:(files:LocalFileEntry[],folderName:string)=>void}){
 const [viewSource,setViewSource]=useState(false);
 const [openMenu,setOpenMenu]=useState(false);
 const [editors,setEditors]=useState<{id:string;label:string;scheme?:string}[]>([]);
 const [fileQuery,setFileQuery]=useState('');
 const [notice,setNotice]=useState('');
 const folderInput=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  let active=true;
  api('/system/editors').then(data=>{if(active&&data?.editors)setEditors(data.editors);}).catch(()=>{});
  return()=>{active=false;};
 },[]);

 const canToggleSource=file.text!=null&&(isMarkdown(file.name)||isHtml(file.name));
 const filteredFolderFiles=folderFiles.filter(item=>(item.relativePath||item.name).toLowerCase().includes(fileQuery.trim().toLowerCase()));

 const showNotice=(msg:string)=>{setNotice(msg);setTimeout(()=>setNotice(prev=>prev===msg?'':prev),2600);};

 const saveAs=()=>{
  const a=document.createElement('a');
  a.href=file.url;
  a.download=file.name;
  a.click();
  setOpenMenu(false);
 };

 const openApp=(scheme:string,label:string)=>{
  setOpenMenu(false);
  try{
   const a=document.createElement('a');
   a.href=scheme;
   a.click();
  }catch{}
  showNotice(`Requested ${label} for ${file.name}`);
 };

 const pickFolder=async()=>{
  if(typeof (window as any).showDirectoryPicker==='function'){
   try{
    const dir=await (window as any).showDirectoryPicker();
    const collected:LocalFileEntry[]=[];
    const walk=async(handle:any,prefix:string)=>{
     for await(const entry of handle.values()){
      if(collected.length>=120)break;
      if(entry.kind==='file'){
       const f=await entry.getFile();
       const text=isTextFile(f.name,f.type)?await f.text():undefined;
       const office=isOfficeFile(f.name)?await parseOfficeFile(f):undefined;
       collected.push({name:f.name,folder:prefix,relativePath:prefix+'/'+f.name,type:f.type,size:f.size,url:URL.createObjectURL(f),text,office});
      }else if(entry.kind==='directory'&&!entry.name.startsWith('.')&&entry.name!=='node_modules'){
       await walk(entry,prefix+'/'+entry.name);
      }
     }
    };
    await walk(dir,dir.name);
    if(collected.length){onFolderLoaded(collected,dir.name);onSelectFile(collected[0]);}
    return;
   }catch{}
  }
  folderInput.current?.click();
 };

 return <div className="local-file-viewer" onClick={()=>setOpenMenu(false)}>
  <div className="local-file-topbar">
   <div className="local-file-breadcrumb" title={file.folder!=='Local Files'?`${file.folder} / ${file.name}`:file.name}>
    <span className="local-file-batch">{file.folder!=='Local Files'?<><Folder size={12}/><span>{file.folder} / {file.name}</span></>:<><FileText size={12}/><span>{file.name}</span></>}</span>
   </div>
   <div className="local-file-actions">
    {canToggleSource&&<button type="button" className="secondary-button compact pill" onClick={()=>setViewSource(!viewSource)}>
     {viewSource?<><Eye size={13}/>View Preview</>:<><Code2 size={13}/>View Source</>}
    </button>}
    <div className="chat-newtab-dots-wrap" onClick={e=>e.stopPropagation()}>
     <button type="button" className="secondary-button compact pill" aria-expanded={openMenu} onClick={()=>setOpenMenu(!openMenu)}>
      <span>Open</span><ChevronDown size={13}/>
     </button>
     {openMenu&&<div className="chat-browser-menu" role="menu">
      {editors.map(ed=><button type="button" key={ed.id} role="menuitem" onClick={()=>{if(ed.scheme)openApp(ed.scheme+encodeURIComponent(file.relativePath),ed.label);else{setOpenMenu(false);showNotice(`${ed.label}: ${file.folder}/${file.name}`);}}}><AppIcon id={ed.id}/>{ed.label}</button>)}
      {editors.length>0&&<div className="menu-divider"/>}
      <button type="button" role="menuitem" onClick={()=>{setOpenMenu(false);void pickFolder();}}><FolderOpen size={14}/>Open in Folder</button>
      <button type="button" role="menuitem" onClick={saveAs}><Download size={14}/>Save As</button>
     </div>}
    </div>
   </div>
  </div>

  {notice&&<div className="chat-browser-toast">{notice}</div>}

  <div className="local-file-split">
   <div className="chat-file-preview-pane">
    {viewSource&&file.text!=null?<pre className="chat-local-file-pre">{file.text}</pre>
     :file.office?<OfficePreviewView data={file.office}/>
     :isHtml(file.name)?<iframe src={file.url} title={file.name} sandbox="allow-scripts allow-same-origin" className="chat-browser-iframe"/>
     :isMarkdown(file.name)?<div className="chat-markdown-preview">{file.text?<MarkdownBoundary fallback={file.text}><Markdown text={file.text}/></MarkdownBoundary>:<p className="empty-note">Empty Markdown file.</p>}</div>
     :file.type.startsWith('image/')?<div className="chat-local-file-view"><img src={file.url} alt={file.name} className="chat-local-file-img"/></div>
     :file.type==='application/pdf'||/\.pdf$/i.test(file.name)?<iframe src={file.url} title={file.name} className="chat-browser-iframe"/>
     :file.type.startsWith('video/')?<div className="chat-local-file-view"><video controls src={file.url} className="chat-local-file-media"/></div>
     :file.type.startsWith('audio/')?<div className="chat-local-file-view"><audio controls src={file.url}/></div>
     :file.text!=null?<pre className="chat-local-file-pre">{file.text}</pre>
     :<div className="chat-local-file-view"><div className="chat-local-file-meta"><FileText size={28}/><strong>{file.name}</strong><small>{(file.size/1024).toFixed(1)} KB</small><button type="button" className="secondary-button compact" onClick={saveAs}>Save As</button></div></div>}
   </div>

   <aside className="chat-file-folder-pane" aria-label="Folder contents">
    <div className="chat-file-folder-head">
     <strong>{file.folder}</strong>
     <button type="button" className="icon-button" title="Open folder" aria-label="Open folder" onClick={()=>void pickFolder()}><FolderOpen size={14}/></button>
    </div>
    <label className="chat-file-folder-search"><Search size={13}/><input aria-label="Search files" placeholder="Search files…" value={fileQuery} onChange={e=>setFileQuery(e.target.value)}/></label>
    <div className="chat-file-folder-list">
     {filteredFolderFiles.map(item=><button type="button" key={item.relativePath+'|'+item.size} className={item.url===file.url?'active':''} onClick={()=>{setViewSource(false);onSelectFile(item);}}>
      <FileText size={13}/><span>{item.name}</span>
     </button>)}
     {!filteredFolderFiles.length&&<small className="empty-note">No matching files.</small>}
    </div>
    <input ref={folderInput} hidden type="file" {...({webkitdirectory:'',directory:''} as any)} onChange={async event=>{
     const picked=[...(event.target.files??[])].slice(0,120);
     if(picked.length){
      const entries=await Promise.all(picked.map(f=>readLocalFileEntry(f)));
      onFolderLoaded(entries,entries[0].folder);
      onSelectFile(entries[0]);
     }
     event.target.value='';
    }}/>
   </aside>
  </div>
 </div>;
}
