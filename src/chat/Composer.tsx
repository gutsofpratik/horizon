import {workspaceProfiles,workspaceMode} from '../workspaces/profiles';
import {useVoiceInput} from './useVoiceInput';
import {isDesktopEdition} from '../platform/edition';
import {createPortal} from 'react-dom';
import {useComposerPosition} from './menu-position';
import {save} from '../app/api';

import {SketchDialog} from './SketchDialog';

import {ApprovalModePicker,composerModes} from './ComposerModes';

import {useComposerMentions} from './use-composer-mentions';

import {useRef,useEffect,useState} from 'react';



import {ArrowUp,Plus,Square,Mic,Pause,Paperclip,X,Folder,Loader2} from 'lucide-react';import {ModelPicker} from './ModelPicker';import {ComposerMenu} from './ComposerMenu';



export function Composer({text,setText,onSend,running,onCancel,models,settings,onModel,onSettings,onRefresh,attachments,onUpload,onRemoveAttachment,projects,projectId,onProject,onCustomize,skills=[],tools=[],layout='welcome',memoryEnabled=true,onMemoryChange,onError,onMode}:{[key:string]:any}){



 const [projectMenu,setProjectMenu]=useState(false);const [creatingProject,setCreatingProject]=useState(false);const [projectName,setProjectName]=useState('');const [projectBusy,setProjectBusy]=useState(false);

 const projectAnchor=useRef<HTMLButtonElement>(null);const projectPosition=useComposerPosition(projectAnchor.current,projectMenu?'projects-open':'projects-closed',250);
 const menuAnchor=useRef<HTMLButtonElement>(null);const field=useRef<HTMLTextAreaElement>(null);const file=useRef<HTMLInputElement>(null);const [menu,setMenu]=useState(false);const [sketch,setSketch]=useState(false);



 useEffect(()=>{if(field.current){field.current.style.height='auto';field.current.style.height=Math.min(field.current.scrollHeight,220)+'px';}},[text,layout]);



 useEffect(()=>{if(!menu)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[menu]);



 const mentions=useComposerMentions({text,setText,field,skills,tools,settings});

 const voice=useVoiceInput({settings,setText,onError,desktop:isDesktopEdition});const dictate=()=>void voice.toggle();




 const picker=<ModelPicker settings={settings} onSettings={onSettings} memoryEnabled={memoryEnabled} onMemoryChange={onMemoryChange} disabled={running} thinking={settings.thinking} onThinking={(thinking:boolean)=>onSettings({...settings,thinking})} models={models} model={settings.model} providerId={settings.providerId} onChange={onModel} onRefresh={onRefresh}/>;



 const mode=settings.accessMode??'chat';



 return <div className={'composer-wrap '+layout+'-composer'} data-layout={layout} onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}} onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();event.stopPropagation();onUpload([...event.dataTransfer.files]);}}}>{sketch&&<SketchDialog onClose={()=>setSketch(false)} onAttach={onUpload} onError={onError}/ >}{mentions.menu}<div className={'composer '+(attachments.length?'has-attachments':'')}>{settings.composerMode&&settings.composerMode!=='chat'&&<div className="composer-mode-chip"><span>{composerModes.find(mode=>mode.id===settings.composerMode)?.label}</span><button aria-label="Clear workflow mode" onClick={()=>onSettings({...settings,composerMode:'chat'})}><X size={12}/></button></div>}



 {attachments.length>0&&<div className="attachment-chips">{attachments.map((attachment:any)=><span className="attachment-chip" key={attachment.id}><Paperclip size={13}/>{attachment.name}<button aria-label={'Remove '+attachment.name} onClick={()=>onRemoveAttachment(attachment.id)}><X size={12}/></button></span>)}</div>}



 <textarea className={voice.recording||voice.busy?"dictation-text":""} readOnly={voice.recording||voice.busy} ref={field} {...mentions.inputProps} aria-label="Message" placeholder={voice.recording||voice.busy?'':running?'Add a follow-up to the queue…':settings.composerMode==='goal'?'Describe your goal. I’ll work through it step by step…':layout==='welcome'?workspaceProfiles[workspaceMode(settings.accessMode)].placeholder:'Write a message…'} value={voice.recording||voice.busy?[text,voice.transcript].filter(Boolean).join(' '):text} onChange={mentions.change} onKeyDown={event=>{if(voice.recording||voice.busy){if(event.key==='Enter')event.preventDefault();return;}if(mentions.keyDown(event))return;if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();if(text.trim()||attachments.length)onSend();}}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();event.stopPropagation();onUpload([...event.dataTransfer.files]);}} rows={layout==='welcome'?2:1}/>



 <div className="composer-bottom"><div className="composer-actions"><button ref={menuAnchor} className="icon-button add-button" aria-label="Add files, skills, and tools" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Plus size={19}/></button><ApprovalModePicker compact settings={settings} onSettings={onSettings} running={running}/>



 {menu&&<ComposerMenu anchor={menuAnchor.current} onSelectMode={(mode:string)=>{onSettings({...settings,composerMode:mode});if(mode==='sketch')setSketch(true);onMode?.(mode);field.current?.focus();}} running={running} onError={onError} onRefresh={onRefresh} memoryEnabled={memoryEnabled} onMemoryChange={onMemoryChange} skills={skills} settings={settings} onSettings={onSettings} onUpload={()=>file.current?.click()} onCustomize={onCustomize} projects={projects} projectId={projectId} onProject={onProject} onClose={()=>setMenu(false)} onInvoke={(name:string)=>{setText('@'+(/\s/.test(name)?JSON.stringify(name):name)+' '+text);field.current?.focus();}}/>}



 <input ref={file} hidden type="file" multiple accept="image/*,.pdf,.docx,.txt,.md,.csv,.tsv,.json,.js,.ts,.py,.html,.css,.xlsx,.xlsm,.xls,.xlsb,.pptx,.ppt,.doc,.dot,.ods,.ots,.odp,.otp,.odt,.ott,.hwp,.hwpx,.markdown,.htm" onChange={event=>{onUpload([...event.target.files??[]]);event.target.value='';}}/>



 </div><div className="composer-actions">{layout==='welcome'&&picker}{voice.recording||voice.busy?<div className="voice-inline" data-recording={voice.recording}><span className="voice-wave" aria-hidden="true">{Array.from({length:9},(_,index)=><i key={index} style={{height:3+voice.level*(5+(index%4)*3)}}/>)}</span><button className="icon-button voice-pause" aria-label={voice.busy?'Finishing dictation':'Stop dictation'} disabled={voice.busy} onClick={()=>void voice.stop()}>{voice.busy?<Loader2 size={17} className="spin"/>:<Pause size={17} fill="currentColor"/>}</button></div>:<button className="icon-button" aria-label="Dictate" onClick={dictate}><Mic size={17}/></button>}{running?<>{(text.trim()||attachments.length>0)&&<button className="send-button" aria-label="Queue message" disabled={voice.recording||voice.busy} onClick={onSend}><ArrowUp size={18}/></button>}{!text.trim()&&!attachments.length&&<button className="send-button stop" aria-label="Stop generation" onClick={onCancel}><Square size={15} fill="currentColor"/></button>}</>:<button className="send-button" aria-label="Send message" disabled={voice.recording||voice.busy||!text.trim()&&!attachments.length||!models.some((item:any)=>item.id===settings.model&&item.providerId===settings.providerId)} onClick={onSend}><ArrowUp size={18}/></button>}</div></div></div>



 <div className="composer-meta"><div className="composer-scope"><div className="composer-project-picker"><button ref={projectAnchor} className="composer-project-trigger" aria-haspopup="menu" aria-expanded={projectMenu} onClick={()=>setProjectMenu(!projectMenu)}><Folder size={12}/>{projects.find((project:any)=>project.id===projectId)?.name??'Add to project'}</button>{projectMenu&&createPortal(<><div className="popover-dismiss" style={{zIndex:69}} onClick={()=>setProjectMenu(false)}/><div ref={projectPosition.menu} style={projectPosition.style} className="composer-project-menu" role="menu"><button role="menuitem" onClick={()=>{onProject(undefined);setProjectMenu(false);}}>No project</button>{projects.map((project:any)=><button role="menuitemradio" aria-checked={project.id===projectId} key={project.id} onClick={()=>{onProject(project.id);setProjectMenu(false);}}><Folder size={14}/>{project.name}</button>)}<button role="menuitem" onClick={()=>{setProjectMenu(false);setCreatingProject(true);}}><Plus size={14}/>Create new project</button></div></>,document.body)}</div>{creatingProject&&createPortal(<div className="modal-backdrop project-dialog-backdrop"><form className="dialog create-project-dialog" role="dialog" aria-modal="true" aria-label="Create project" onSubmit={async event=>{event.preventDefault();if(!projectName.trim()||projectBusy)return;setProjectBusy(true);try{const project=await save('projects',{name:projectName.trim(),description:''});await onRefresh();onProject(project.id);setCreatingProject(false);setProjectName('');}catch(error){onError?.((error as Error).message);}finally{setProjectBusy(false);}}}><div className="dialog-heading"><h2>Create project</h2><button type="button" className="icon-button" aria-label="Close" onClick={()=>setCreatingProject(false)}><X size={18}/></button></div><label>Project name<input autoFocus value={projectName} onChange={event=>setProjectName(event.target.value)} maxLength={160}/></label><button className="primary-button" disabled={!projectName.trim()||projectBusy}>{projectBusy?'Creating…':'Create project'}</button></form></div>,document.body)}</div><div className="composer-meta-right">{layout==='conversation'&&picker}</div></div></div>;



}

