import {MessageCircle,Code2} from 'lucide-react';
import {workspaceProfiles,workspaceMode} from './profiles';
export function WorkspaceSwitcher({mode,onChange,disabled=false}:any){return <div className="workspace-switcher" role="tablist" aria-label="Workspaces">{([['chat',MessageCircle],['code',Code2]] as const).map(([id,Icon])=><button key={id} role="tab" aria-selected={id==='chat'?workspaceMode(mode)!=='code':workspaceMode(mode)==='code'} disabled={disabled} onClick={()=>onChange(id)}><Icon size={15}/>{workspaceProfiles[id].label}</button>)}</div>;}
export function WorkspaceHome(_props:any){
 return null;
}
