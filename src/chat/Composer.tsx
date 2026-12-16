import {workspaceProfiles,workspaceMode} from '../workspaces/profiles';
import {useVoiceInput} from './useVoiceInput';
import {isDesktopEdition} from '../platform/edition';
import {createPortal} from 'react-dom';
import {useComposerPosition} from './menu-position';
import {save} from '../app/api';

import {ResearchScope} from './ResearchScope';
import {SketchDialog} from './SketchDialog';

import {ApprovalModePicker,composerModes} from './ComposerModes';

import {useComposerMentions} from './use-composer-mentions';

import {useRef,useEffect,useState} from 'react';



import {ArrowUp,Plus,Square,Mic,Pause,Paperclip,X,Folder,Loader2,Search,BookOpen,Globe,FileText,Puzzle} from 'lucide-react';import {ModelPicker} from './ModelPicker';import {ComposerMenu} from './ComposerMenu';
import {api} from '../app/api';
import {resolveComposerContextState} from './context-limit';



const KNOWN_SITES:Record<string,string>={
 'youtube.com':'YouTube','youtu.be':'YouTube','github.com':'GitHub','google.com':'Google',
 'chatgpt.com':'ChatGPT','openai.com':'OpenAI','claude.ai':'Claude','anthropic.com':'Anthropic',
 'reddit.com':'Reddit','x.com':'X','twitter.com':'X','wikipedia.org':'Wikipedia',
 'linkedin.com':'LinkedIn','netflix.com':'Netflix','amazon.com':'Amazon'
};
function formatChatSiteTitle(raw:string){
 try{
  const host=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw).hostname.replace(/^www\./i,'').toLowerCase();
  const base=KNOWN_SITES[host]??(()=>{
   const parts=host.split('.');
   const main=parts.length>=2?parts[parts.length-2]:parts[0];
   return main?main.charAt(0).toUpperCase()+main.slice(1):host;
  })();
  return base.length>8?base.slice(0,8)+'...':base;
 }catch{return raw.slice(0,8)+'...';}
}
function extractChatDomain(raw:string){
 try{return new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw).hostname;}catch{return '';}
}



export function Composer({text,setText,onSend,running,onCancel,models,settings,onModel,onSettings,onRefresh,attachments,artifacts=[],onUpload,onRemoveAttachment,projects,projectId,onProject,onCustomize,onOpenSettings,incognito=false,compaction,contextUsedTokens=0,skills=[],tools=[],layout='welcome',memoryEnabled=true,onMemoryChange,onError,onMode,onPromptLibrary,researchScope,onResearchScope}:{[key:string]:any}){
 const [usageOpen,setUsageOpen]=useState(false);
 const [modelContextTokens,setModelContextTokens]=useState<number|null>(null);
 const [usingModelDefaults,setUsingModelDefaults]=useState(false);
 const [urlTags,setUrlTags]=useState<{url:string;title:string;domain:string}[]>([]);
 const [brokenFavs,setBrokenFavs]=useState<Record<string,boolean>>({});
 const urlTimer=useRef<ReturnType<typeof setTimeout>|null>(null);

 useEffect(()=>{
  if(!settings.providerId||!settings.model){setModelContextTokens(null);setUsingModelDefaults(false);return;}
  let active=true;
  api('/model-configuration?providerId='+encodeURIComponent(settings.providerId)+'&model='+encodeURIComponent(settings.model))
   .then(data=>{if(active){setModelContextTokens(typeof data?.contextTokens==='number'&&data.contextTokens>0?data.contextTokens:null);setUsingModelDefaults(!!data?.usingModelDefaults);}})
   .catch(()=>{if(active){setModelContextTokens(null);setUsingModelDefaults(false);}});
  return()=>{active=false;};
 },[settings.providerId,settings.model,settings.modelDefaults?.minimumContext]);



 const [projectMenu,setProjectMenu]=useState(false);const [filesMenu,setFilesMenu]=useState(false);const [pluginsMenu,setPluginsMenu]=useState(false);const [installedPlugins,setInstalledPlugins]=useState<any[]>([]);const [creatingProject,setCreatingProject]=useState(false);const [projectName,setProjectName]=useState('');const [projectFolder,setProjectFolder]=useState('');const [projectBusy,setProjectBusy]=useState(false);const folderInput=useRef<HTMLInputElement>(null);

 const projectAnchor=useRef<HTMLButtonElement>(null);const projectPosition=useComposerPosition(projectAnchor.current,projectMenu?'projects-open':'projects-closed',250);
 const filesAnchor=useRef<HTMLButtonElement>(null);const filesPosition=useComposerPosition(filesAnchor.current,filesMenu?'files-open':'files-closed',260);
 const pluginsAnchor=useRef<HTMLButtonElement>(null);const pluginsPosition=useComposerPosition(pluginsAnchor.current,pluginsMenu?'plugins-open':'plugins-closed',260);

 useEffect(()=>{
  if(!pluginsMenu)return;
  let active=true;
  api('/plugins').then(data=>{if(active)setInstalledPlugins(Array.isArray(data)?data:[]);}).catch(()=>{});
  return()=>{active=false;};
 },[pluginsMenu]);
 const menuAnchor=useRef<HTMLButtonElement>(null);const field=useRef<HTMLTextAreaElement>(null);const file=useRef<HTMLInputElement>(null);const [menu,setMenu]=useState(false);const [menuClosing,setMenuClosing]=useState(false);const [sketch,setSketch]=useState(false);
 const closeMenuSmooth=()=>{setMenuClosing(true);setTimeout(()=>{setMenu(false);setMenuClosing(false);},130);};



 useEffect(()=>{if(field.current){field.current.style.height='auto';field.current.style.height=Math.min(field.current.scrollHeight,220)+'px';}},[text,layout]);



 useEffect(()=>{if(!menu)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[menu]);



 const mentions=useComposerMentions({text,setText,field,skills,tools,settings});

 const voice=useVoiceInput({settings,setText,onError,desktop:isDesktopEdition});const dictate=()=>void voice.toggle();




 const picker=<ModelPicker onSettings={onSettings} onOpenSettings={onOpenSettings} memoryEnabled={memoryEnabled} onMemoryChange={onMemoryChange} disabled={false} thinking={settings.thinking} reasoningEffort={settings.reasoningEffort} onEffort={(reasoningEffort:string)=>onSettings({...settings,reasoningEffort,thinking:reasoningEffort!=='none'})} models={models} model={settings.model} providerId={settings.providerId} onChange={onModel} onRefresh={onRefresh}/>;



 const mode=settings.accessMode??'chat';



 const activeMode=workspaceMode(settings.accessMode)==='cowork'?'cowork':'chat';
 const selectedModel=models.find((item:any)=>item.id===settings.model&&item.providerId===settings.providerId);
 const {contextLimit,isModelDefault,usedTokens,usagePct,remainingTokens}=resolveComposerContextState({settings,selectedModel,modelContextTokens,usingModelDefaults,contextUsedTokens,draftText:text});
 const r=7,circ=2*Math.PI*r,dashOffset=circ-(usagePct/100)*circ;
 const activeModeItem=settings.composerMode&&settings.composerMode!=='chat'?composerModes.find(m=>m.id===settings.composerMode):null;
 const activeResearch=settings.researchStrategy==='deep_search'?{label:'Deep Search',icon:Search}:settings.researchStrategy==='deep_research'?{label:'Deep Research',icon:BookOpen}:null;
 const activeSkills=skills.filter((s:any)=>new RegExp('(?:^|\\s)@(?:'+s.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'|'+JSON.stringify(s.name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')\\b','i').test(text));
 const hasInlineTags=!!activeModeItem||!!activeResearch||activeSkills.length>0||urlTags.length>0;
 const sendWithUrls=()=>{
  const full=[...urlTags.map(u=>u.url),text].filter(Boolean).join(' ').trim();
  if(!full&&!attachments.length)return;
  onSend(urlTags.length?full:undefined);
  setUrlTags([]);
 };
 const extractUrlsOnChange=(nextText:string,forceExtract=false)=>{
  if(urlTimer.current){clearTimeout(urlTimer.current);urlTimer.current=null;}
  const pattern=forceExtract?/(https?:\/\/[^\s]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?)/gi:/(https?:\/\/[^\s]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?)(?=\s)/gi;
  const found:string[]=[];
  const cleaned=nextText.replace(pattern,match=>{
   const normalized=/^https?:\/\//i.test(match)?match:'https://'+match;
   found.push(normalized);
   return '';
  }).replace(/^\s+/,'');
  if(found.length){
   setUrlTags(prev=>{
    const next=[...prev];
    for(const url of found){
     if(!next.some(u=>u.url===url))next.push({url,title:formatChatSiteTitle(url),domain:extractChatDomain(url)});
    }
    return next;
   });
   setText(cleaned);
   return true;
  }
  if(!forceExtract&&/(?:https?:\/\/[a-z0-9.-]+\.[a-z]{2,}|(?:www\.)?[a-z0-9-]+\.(?:com|org|net|io|ai|dev|app|co|edu|gov|in|uk|me|tv|gg|xyz|info|biz|be))(?:\/[^\s]*)?$/i.test(nextText.trim())){
   urlTimer.current=setTimeout(()=>{extractUrlsOnChange(nextText,true);},380);
  }
  return false;
 };
 const contextLabel=contextLimit!==null?`${usedTokens.toLocaleString()} / ${contextLimit.toLocaleString()} tokens (${usagePct}%)${isModelDefault?' · Model default':''}`:`${usedTokens.toLocaleString()} tokens · Provider-managed`;
 const contextMeter=<div className="context-meter-wrap"><button type="button" className="icon-button context-meter-btn" aria-label={`Context window usage: ${contextLabel}`} title={`Context: ${contextLabel}`} onClick={()=>setUsageOpen(!usageOpen)}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r={r} fill="none" stroke="var(--line)" strokeWidth="2.2"/><circle cx="9" cy="9" r={r} fill="none" stroke={usagePct>=85?'#bd5744':'var(--accent)'} strokeWidth="2.2" strokeDasharray={circ} strokeDashoffset={dashOffset} strokeLinecap="round" transform="rotate(-90 9 9)"/></svg></button>{usageOpen&&<><div className="popover-dismiss" style={{zIndex:69}} onClick={()=>setUsageOpen(false)}/><div className="context-meter-popover" role="dialog" aria-label="Context window usage"><strong>Context window</strong><div className="context-meter-bar"><div style={{width:usagePct+'%'}}/></div><div className="context-meter-stats"><div><span>Used</span><strong>{usedTokens.toLocaleString()} tokens{contextLimit!==null?` (${usagePct}%)`:''}</strong></div>{remainingTokens!==null&&<div><span>Remaining</span><strong>{remainingTokens.toLocaleString()} tokens</strong></div>}<div><span>Limit</span><strong>{contextLimit!==null?`${contextLimit.toLocaleString()} tokens${isModelDefault?' (Model default)':''}`:'Provider-managed'}</strong></div><div><span>Compaction</span><strong>{compaction?.revision||compaction?.summary?`Rev ${compaction.revision??1}${compaction.summary?` · ${Math.ceil(String(compaction.summary).length/2.4).toLocaleString()} tok summary`:''}`:(settings?.autoCompact!==false?'Auto · ready':'Off')}</strong></div></div></div></>}</div>;
 return <div className={'composer-wrap '+layout+'-composer'} data-layout={layout} onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}} onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();event.stopPropagation();onUpload([...event.dataTransfer.files]);}}}>{sketch&&<SketchDialog onClose={()=>setSketch(false)} onAttach={onUpload} onError={onError}/ >}{mentions.menu}<div className={'composer '+(attachments.length?'has-attachments ':'')+(hasInlineTags?'has-tags':'')}>

 {attachments.length>0&&<div className="attachment-chips">{attachments.map((attachment:any)=><span className="attachment-chip" key={attachment.id}><Paperclip size={13}/>{attachment.name}<button aria-label={'Remove '+attachment.name} onClick={()=>onRemoveAttachment(attachment.id)}><X size={12}/></button></span>)}</div>}

 <div className="composer-input-row" onClick={()=>field.current?.focus()}>
 {hasInlineTags&&<div className="composer-inline-tags">{activeModeItem&&(()=>{const Icon=activeModeItem.icon;return <span className="composer-tag-pill"><Icon size={13}/><span>{activeModeItem.label}</span><button type="button" aria-label={'Remove '+activeModeItem.label} onClick={e=>{e.stopPropagation();onSettings({...settings,composerMode:'chat'});}}><X size={11}/></button></span>;})()}{activeResearch&&(()=>{const Icon=activeResearch.icon;return <span className="composer-tag-pill"><Icon size={13}/><span>{activeResearch.label}</span>{onResearchScope&&<ResearchScope value={researchScope} onSave={onResearchScope}/>}<button type="button" aria-label={'Remove '+activeResearch.label} onClick={e=>{e.stopPropagation();onSettings({...settings,researchStrategy:'standard'});}}><X size={11}/></button></span>;})()}{activeSkills.map((s:any)=><span className="composer-tag-pill" key={s.id}><BookOpen size={13}/><span>{s.name}</span><button type="button" aria-label={'Remove '+s.name} onClick={e=>{e.stopPropagation();setText(text.replace(new RegExp('(?:^|\\s)@(?:'+s.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'|'+JSON.stringify(s.name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')\\s*','ig'),' ').trimStart());}}><X size={11}/></button></span>)}{urlTags.map(u=><span className="composer-tag-pill" key={u.url} title={u.url}>{u.domain&&!brokenFavs[u.domain]?<img className="chat-tab-favicon" src={'https://www.google.com/s2/favicons?domain='+encodeURIComponent(u.domain)+'&sz=32'} alt="" onError={()=>setBrokenFavs(prev=>({...prev,[u.domain]:true}))}/>:<Globe size={13}/>}<span>{u.title}</span><button type="button" aria-label={'Remove '+u.title} onClick={e=>{e.stopPropagation();setUrlTags(prev=>prev.filter(x=>x.url!==u.url));}}><X size={11}/></button></span>)}</div>}

 <textarea className={voice.recording||voice.busy?"dictation-text":""} readOnly={voice.recording||voice.busy} ref={field} {...mentions.inputProps} aria-label="Message" placeholder={voice.recording||voice.busy||hasInlineTags?'':running?'Add a follow-up to the queue…':settings.composerMode==='goal'?'Describe your goal. I’ll work through it step by step…':layout==='welcome'?workspaceProfiles[workspaceMode(settings.accessMode)].placeholder:'Write a message…'} value={voice.recording||voice.busy?[text,voice.transcript].filter(Boolean).join(' '):text} onPaste={event=>{const pasted=event.clipboardData.getData('text');if(pasted&&/^(https?:\/\/[^\s]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?)$/i.test(pasted.trim())){event.preventDefault();extractUrlsOnChange(pasted.trim(),true);}}} onChange={event=>{if(!extractUrlsOnChange(event.target.value,false))mentions.change(event);}} onKeyDown={event=>{if(voice.recording||voice.busy){if(event.key==='Enter')event.preventDefault();return;}if(mentions.keyDown(event))return;if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();if(text.trim()||attachments.length||urlTags.length)sendWithUrls();}}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();event.stopPropagation();onUpload([...event.dataTransfer.files]);}} rows={layout==='welcome'?2:1}/>
 </div>



 <div className="composer-bottom"><div className="composer-actions"><button ref={menuAnchor} className="icon-button add-button" aria-label="Add files, skills, and tools" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Plus size={19}/></button>{layout==='welcome'&&!incognito&&workspaceMode(settings.accessMode)!=='code'&&<div className="composer-chat-work-switch" data-active={activeMode} role="group" aria-label="Mode switch"><span className="switch-thumb" aria-hidden="true"/><button type="button" className={activeMode==='chat'?'active':''} disabled={running} onClick={()=>onSettings({...settings,accessMode:'chat',composerMode:'chat'})}>Chat</button><button type="button" className={activeMode==='cowork'?'active':''} disabled={running} onClick={()=>onSettings({...settings,accessMode:'cowork',composerMode:'chat'})}>Work</button></div>}{workspaceMode(settings.accessMode)!=='chat'&&<ApprovalModePicker compact settings={settings} onSettings={onSettings} running={running}/>}



 {menu&&<ComposerMenu onPromptLibrary={onPromptLibrary} closing={menuClosing} anchor={menuAnchor.current} text={text} onSelectMode={(mode:string)=>{onSettings({...settings,composerMode:mode});if(mode==='sketch')setSketch(true);onMode?.(mode);field.current?.focus();}} running={running} onError={onError} onRefresh={onRefresh} memoryEnabled={memoryEnabled} onMemoryChange={onMemoryChange} skills={skills} settings={settings} onSettings={onSettings} onUpload={()=>file.current?.click()} onCustomize={onCustomize} projects={projects} projectId={projectId} onProject={onProject} onClose={closeMenuSmooth} onInvoke={(name:string)=>{const tag='@'+(/\s/.test(name)?JSON.stringify(name):name);if(!text.toLowerCase().includes(tag.toLowerCase()))setText(tag+' '+text);field.current?.focus();}}/>}



 <input ref={file} hidden type="file" multiple accept="image/*,.pdf,.docx,.txt,.md,.csv,.tsv,.json,.js,.ts,.py,.html,.css,.xlsx,.xlsm,.xls,.xlsb,.pptx,.ppt,.doc,.dot,.ods,.ots,.odp,.otp,.odt,.ott,.hwp,.hwpx,.markdown,.htm" onChange={event=>{onUpload([...event.target.files??[]]);event.target.value='';}}/>



 </div><div className="composer-actions">{picker}{(usedTokens>0||layout!=='welcome')&&contextMeter}{voice.recording||voice.busy?<div className="voice-inline" data-recording={voice.recording}><span className="voice-wave" aria-hidden="true">{Array.from({length:9},(_,index)=><i key={index} style={{height:3+voice.level*(5+(index%4)*3)}}/>)}</span><button className="icon-button voice-pause" aria-label={voice.busy?'Finishing dictation':'Stop dictation'} disabled={voice.busy} onClick={()=>void voice.stop()}>{voice.busy?<Loader2 size={17} className="spin"/>:<Pause size={17} fill="currentColor"/>}</button></div>:<button className="icon-button" aria-label="Dictate" onClick={dictate}><Mic size={17}/></button>}{running?<>{(text.trim()||attachments.length>0||urlTags.length>0)&&<button className="send-button" aria-label="Queue message" disabled={voice.recording||voice.busy} onClick={sendWithUrls}><ArrowUp size={18}/></button>}<button className="send-button stop" aria-label="Stop generation" onClick={onCancel}><Square size={15} fill="currentColor"/></button></>:<button className="send-button" aria-label="Send message" disabled={voice.recording||voice.busy||!text.trim()&&!attachments.length&&!urlTags.length||!models.some((item:any)=>item.id===settings.model&&item.providerId===settings.providerId)} onClick={sendWithUrls}><ArrowUp size={18}/></button>}</div></div></div>



 {(layout==='welcome'&&workspaceMode(settings.accessMode)!=='chat')&&<div className="composer-meta"><div className="composer-scope"><div className="composer-project-picker"><button ref={projectAnchor} className="composer-project-trigger" aria-haspopup="menu" aria-expanded={projectMenu} onClick={()=>setProjectMenu(!projectMenu)}><Folder size={13}/>{projects.find((project:any)=>project.id===projectId)?.name??'Add to project'}</button>{projectMenu&&createPortal(<><div className="popover-dismiss" style={{zIndex:69}} onClick={()=>setProjectMenu(false)}/><div ref={projectPosition.menu} style={projectPosition.style} className="composer-project-menu" role="menu"><button role="menuitem" onClick={()=>{onProject(undefined);setProjectMenu(false);}}>No project</button>{projects.map((project:any)=><button role="menuitemradio" aria-checked={project.id===projectId} key={project.id} onClick={()=>{onProject(project.id);setProjectMenu(false);}}><Folder size={14}/>{project.name}</button>)}<button role="menuitem" onClick={()=>{setProjectMenu(false);setCreatingProject(true);}}><Plus size={14}/>Create new project</button></div></>,document.body)}</div>{creatingProject&&createPortal(<div className="modal-backdrop project-dialog-backdrop"><form className="dialog create-project-dialog" role="dialog" aria-modal="true" aria-label="Create project" onSubmit={async event=>{event.preventDefault();if(!projectName.trim()||projectBusy)return;setProjectBusy(true);try{const folder=projectFolder.trim();const project=await save('projects',{name:projectName.trim(),description:'',...(folder?{repositories:[folder]}:{})});await onRefresh();onProject(project.id);setCreatingProject(false);setProjectName('');setProjectFolder('');}catch(error){onError?.((error as Error).message);}finally{setProjectBusy(false);}}}><div className="dialog-heading"><h2>Create project</h2><button type="button" className="icon-button" aria-label="Close" onClick={()=>{setCreatingProject(false);setProjectFolder('');}}><X size={18}/></button></div><label>Project name<input autoFocus value={projectName} onChange={event=>setProjectName(event.target.value)} placeholder="A name for this project" maxLength={160}/></label><label>Select folder<div className="create-project-folder-row"><input value={projectFolder} onChange={event=>setProjectFolder(event.target.value)} placeholder="Folder path (optional)"/><button type="button" className="secondary-button" onClick={async()=>{if(typeof (window as any).showDirectoryPicker==='function'){try{const dir=await (window as any).showDirectoryPicker();if(dir?.name)setProjectFolder(dir.name);}catch{}}else{folderInput.current?.click();}}}><Folder size={14}/>Select folder</button></div></label><input ref={folderInput} hidden type="file" {...({webkitdirectory:'',directory:''} as any)} onChange={event=>{const first=event.target.files?.[0] as any;const rel=first?.webkitRelativePath;if(rel)setProjectFolder(rel.split('/')[0]);event.target.value='';}}/><button className="primary-button" disabled={!projectName.trim()||projectBusy}>{projectBusy?'Creating…':'Create project'}</button></form></div>,document.body)}{workspaceMode(settings.accessMode)==='cowork'&&<>
 <button ref={filesAnchor} type="button" className="composer-meta-action" aria-haspopup="menu" aria-expanded={filesMenu} onClick={()=>{setProjectMenu(false);setPluginsMenu(false);setFilesMenu(!filesMenu);}}><FileText size={12}/>Files</button>
 {filesMenu&&createPortal(<><div className="popover-dismiss" style={{zIndex:69}} onClick={()=>setFilesMenu(false)}/><div ref={filesPosition.menu} style={filesPosition.style} className="composer-project-menu" role="menu" aria-label="Artifact files">
  {artifacts.length>0?artifacts.map((art:any)=><button type="button" role="menuitem" key={art.id} onClick={()=>{const tag='@'+(/\s/.test(art.title??art.name??'file')?JSON.stringify(art.title??art.name??'file'):(art.title??art.name??'file'));if(!text.toLowerCase().includes(tag.toLowerCase()))setText(tag+' '+text);setFilesMenu(false);field.current?.focus();}}><FileText size={14}/><span>{art.title??art.name??'Untitled artifact'}</span></button>):<p className="empty-note">No artifact files yet.</p>}
  <button type="button" role="menuitem" onClick={()=>{setFilesMenu(false);file.current?.click();}}><Plus size={14}/>Upload from computer</button>
 </div></>,document.body)}
 <button ref={pluginsAnchor} type="button" className="composer-meta-action" aria-haspopup="menu" aria-expanded={pluginsMenu} onClick={()=>{setProjectMenu(false);setFilesMenu(false);setPluginsMenu(!pluginsMenu);}}><Puzzle size={12}/>Plugins</button>
 {pluginsMenu&&createPortal(<><div className="popover-dismiss" style={{zIndex:69}} onClick={()=>setPluginsMenu(false)}/><div ref={pluginsPosition.menu} style={pluginsPosition.style} className="composer-project-menu" role="menu" aria-label="Installed plugins">
  {installedPlugins.length>0?installedPlugins.map((plug:any)=><button type="button" role="menuitem" key={plug.id} onClick={()=>{const tag='@'+(/\s/.test(plug.name)?JSON.stringify(plug.name):plug.name);if(!text.toLowerCase().includes(tag.toLowerCase()))setText(tag+' '+text);setPluginsMenu(false);field.current?.focus();}}><Puzzle size={14}/><span>{plug.name}</span></button>):<p className="empty-note">No plugins installed.</p>}
  <button type="button" role="menuitem" onClick={()=>{setPluginsMenu(false);onCustomize?.('plugins');}}><Plus size={14}/>Manage plugins</button>
 </div></>,document.body)}
</>}</div><div className="composer-meta-right"/></div>}</div>;



}

