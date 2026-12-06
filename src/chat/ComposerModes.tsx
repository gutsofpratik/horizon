import {ListTodo,Target,Pencil,Presentation,FileText,Sheet,Monitor,Globe} from 'lucide-react';
import {workspaceMode} from '../workspaces/profiles';
export const composerModes=[
 {id:'plan',label:'Plan',desc:'Break work into a clear step-by-step plan',icon:ListTodo},
 {id:'goal',label:'Goal',desc:'Work autonomously toward a multi-step goal',icon:Target},
 {id:'sketch',label:'Sketch',desc:'Draw or annotate a quick visual sketch',icon:Pencil},
 {id:'presentation',label:'Presentation',desc:'Create slide decks and visual outlines',icon:Presentation},
 {id:'pdf',label:'PDF',desc:'Generate or analyze formatted PDF documents',icon:FileText},
 {id:'excel',label:'Excel',desc:'Build spreadsheets, formulas, and tables',icon:Sheet},
 {id:'slides',label:'Slides',desc:'Design structured presentation slides',icon:Presentation},
 {id:'computer',label:'Computer use',desc:'Control desktop apps and interfaces',icon:Monitor},
 {id:'browser',label:'Browser',desc:'Browse and interact with live web pages',icon:Globe},
];
const chatOnlyIds=new Set(['presentation','pdf','excel','slides','computer','browser']);
export function ComposerModes({settings,onSelect,running}:any){
 const isChat=workspaceMode(settings?.accessMode)==='chat';
 const list=isChat?composerModes.filter(item=>chatOnlyIds.has(item.id)):composerModes;
 return <>{list.map(({id,label,desc,icon:Icon})=><button role="menuitemradio" aria-checked={settings.composerMode===id} key={id} disabled={running} onClick={()=>onSelect(id)}><Icon size={16}/><span className="composer-menu-item-text"><strong>{label}</strong><small>{desc}</small></span>{settings.composerMode===id&&<span className="mode-selected-dot"/>}</button>)}</>;
}
export {PermissionsPicker as ApprovalModePicker} from './PermissionsPicker';
