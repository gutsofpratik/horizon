import {isGenOfficeDocument} from '../../packages/contracts/src/document-preview';
import {GenOfficePreview} from '../artifacts/GenOfficePreview';
import {ProjectReferences} from './ProjectReferences';
import {DocumentActions} from '../artifacts/DocumentActions';
import {useEffect,useState} from 'react';
import {Download,Eye,FileText,Unlink} from 'lucide-react';
import {api} from './api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface ProjectFile {
 id:string;
 name:string;
 size?:number;
 mediaType?:string;
 available:boolean;
 previewable?:boolean;
}

export function ProjectFiles({project,onClose,onChange}:{project:{id:string;name:string};onClose:()=>void;onChange:()=>void}){
 const [files,setFiles]=useState<ProjectFile[]>();
 const [selected,setSelected]=useState<ProjectFile>();
 const [preview,setPreview]=useState<{previewUrl:string;previewable:boolean;previewStale?:boolean;mediaType?:string;contentHash?:string}>();
 const [detach,setDetach]=useState<ProjectFile>();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const root='/projects/'+encodeURIComponent(project.id)+'/files';
 useEffect(()=>{
  let active=true;
  api<{files:ProjectFile[]}>(root).then(value=>{if(active)setFiles(value.files);}).catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[root]);
 const fileId=selected?.id;
 useEffect(()=>{
  setPreview(undefined);
  if(!fileId)return;
  let active=true;
  api('/files/'+encodeURIComponent(fileId)+'/info').then(value=>{if(active)setPreview(value);}).catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[fileId]);
 const detachFile=async(file:ProjectFile)=>{
  setBusy(true);
  setError('');
  try{
   await api(root+'/'+encodeURIComponent(file.id),{method:'DELETE'});
   setFiles(previous=>previous?.filter(item=>item.id!==file.id));
   if(selected?.id===file.id)setSelected(undefined);
   setDetach(undefined);
   onChange();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 return <SettingsDialog title={project.name+' files and references'} onClose={onClose}>
  {error&&<p role="alert" className="message-error">{error}</p>}
  {!files?<p role="status">{error?'File list unavailable':'Loading files…'}</p>:!files.length?<p className="form-note">No files attached. Add files from the project editor.</p>:<ul className="project-file-list">
   {files.map(file=><li key={file.id}>
    <FileText size={16} aria-hidden="true"/>
    <div><strong>{file.name}</strong><small>{file.available?[file.mediaType,typeof file.size==='number'?(file.size/1024).toLocaleString(undefined,{maximumFractionDigits:1})+' KiB':undefined].filter(Boolean).join(' · '):'Unavailable'}</small></div>
    <div className="button-group">
     {file.previewable&&<button type="button" className="icon-button" aria-label={'Preview '+file.name} aria-pressed={selected?.id===file.id} onClick={()=>{setError('');setSelected(selected?.id===file.id?undefined:file);}}><Eye size={15}/></button>}
     {file.available&&<a className="icon-button" aria-label={'Download '+file.name} href={'/api/files/'+encodeURIComponent(file.id)} download={file.name}><Download size={15}/></a>}
     <button type="button" className="icon-button" disabled={busy} aria-label={'Detach '+file.name} onClick={()=>setDetach(file)}><Unlink size={15}/></button>
    </div>
   </li>)}
  </ul>}
  {detach&&<div className="project-file-confirm" role="group" aria-label="Confirm detaching file">
   <p>Detach {detach.name} from this project? The original file stays on disk.</p>
   <div className="button-group"><button className="secondary-button compact" disabled={busy} onClick={()=>setDetach(undefined)}>Cancel</button><button className="primary-button compact" disabled={busy} onClick={()=>void detachFile(detach)}>Detach file</button></div>
  </div>}
  {selected&&<div className="project-file-preview"><DocumentActions key={selected.id} file={selected} projectId={project.id}/ >
   {isGenOfficeDocument(selected.name)&&preview?<GenOfficePreview key={selected.id} file={{...selected,contentHash:preview.contentHash}} projectId={project.id}/>:preview?.previewable&&!preview.previewStale?<iframe key={selected.id} title={selected.name} src={preview.previewUrl} sandbox={preview.mediaType==='application/pdf'?undefined:'allow-scripts'}/>:<p className="form-note">{preview?'Preview unavailable for this revision. Download the file to open it.':'Opening preview…'}</p>}
  </div>}
  <ProjectReferences projectId={project.id}/>
 </SettingsDialog>;
}
