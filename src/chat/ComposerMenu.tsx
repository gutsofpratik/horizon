import {ComposerModes} from './ComposerModes';
import {ModelOptions} from './ModelOptions';
import {workspaceMode} from '../workspaces/profiles';
import {createPortal} from 'react-dom';
import {useComposerPosition} from './menu-position';
import {useState,useEffect} from 'react';
import {Paperclip,BookOpen,Bookmark,Plug,Puzzle} from 'lucide-react';
import {api} from '../app/api';

export function ComposerMenu({anchor,skills,settings,text='',closing=false,onSettings,onUpload,onPromptLibrary,onInvoke,onSelectMode,onClose,onError,running=false}:any){
 const position=useComposerPosition(anchor,'main',360);
 const [connectors,setConnectors]=useState<any[]>([]);
 const [plugins,setPlugins]=useState<any[]>([]);
 useEffect(()=>{
  let cancelled=false;
  Promise.all([api('/connectors'),api('/plugins')]).then(([connections,packages])=>{
   if(!cancelled){setConnectors(connections??[]);setPlugins(packages??[]);}
  }).catch(error=>onError?.(error.message));
  return()=>{cancelled=true;};
 },[]);

 const installed=skills.filter((skill:any)=>(skill.installed||skill.source==='installed'||skill.local)&&skill.enabled!==false);
 const connectedConnectors=connectors.filter((c:any)=>c.status==='connected');
 const invoke=(skill:any)=>{onInvoke(skill.name);onClose();};
 const isChat=workspaceMode(settings?.accessMode)==='chat';

 return createPortal(<>
  <div style={{zIndex:69}} className="popover-dismiss" onClick={onClose}/>
  <div ref={position.menu} style={position.style} data-closing={closing?'true':'false'} className="attachment-menu composer-tools-menu" role="menu" aria-label="Files and tools" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();onClose();}}}>
   <button role="menuitem" onClick={()=>{onUpload();onClose();}}><Paperclip size={16}/><span className="composer-menu-item-text"><strong>Add files</strong><small>Up to eight files per message</small></span></button>
   {onPromptLibrary&&<button type="button" role="menuitem" onClick={()=>{onClose();onPromptLibrary();}}><Bookmark size={16}/><span className="composer-menu-item-text"><strong>Prompt library</strong><small>Find or save a reusable prompt</small></span></button>}
   <ComposerModes settings={settings} running={running} onSelect={(mode:string)=>{onSelectMode(mode);onClose();}}/>
   <ModelOptions settings={settings} onSettings={onSettings} running={running} onClose={onClose}/>
   {!isChat&&<>
    {installed.map((skill:any)=>{const active=new RegExp('^@'+skill.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(text.trim());return <button role="menuitemradio" aria-checked={active} key={'skill-'+skill.id} title={skill.description} onClick={()=>invoke(skill)}><BookOpen size={16}/><span className="composer-menu-item-text"><strong>{skill.name}</strong>{skill.description&&<small>{skill.description}</small>}</span>{active&&<span className="mode-selected-dot"/>}</button>;})}
    {connectedConnectors.map((c:any)=><button role="menuitem" key={'conn-'+c.id} onClick={()=>{onInvoke(c.name);onClose();}}><Plug size={16}/><span className="composer-menu-item-text"><strong>{c.name}</strong><small>Connected service</small></span></button>)}
    {plugins.map((p:any)=><button role="menuitem" key={'plug-'+p.id} onClick={()=>{onInvoke(p.name);onClose();}}><Puzzle size={16}/><span className="composer-menu-item-text"><strong>{p.name}</strong><small>Installed plugin</small></span></button>)}
   </>}
  </div>
 </>,document.body);
}
