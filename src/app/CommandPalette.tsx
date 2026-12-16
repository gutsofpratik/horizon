import {useId,useState} from 'react';
import {Search,ArrowRight} from 'lucide-react';
import {SettingsDialog} from '../settings/SettingsDialog';

export interface HorizonCommand {
 id:string;
 label:string;
 terms?:string;
 shortcut?:string;
 run:()=>void;
}
export function CommandPalette({commands,onClose}:{commands:HorizonCommand[];onClose:()=>void}){
 const [query,setQuery]=useState(''),[current,setCurrent]=useState(0),[reference,setReference]=useState(false);
 const listId=useId();
 const rows=commands.filter(command=>!reference||command.shortcut).filter(command=>(command.label+' '+(command.terms??'')).toLowerCase().includes(query.trim().toLowerCase()));
 const run=(command:HorizonCommand)=>{onClose();command.run();};
 return <SettingsDialog title="Horizon commands" onClose={onClose}>
  <label className="settings-search">
   <Search size={16}/>
   <input autoFocus role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={rows[current]?listId+'-'+current:undefined}
    aria-label="Find a command" placeholder="Find a command" value={query} onChange={event=>{setQuery(event.target.value);setCurrent(0);}}
    onKeyDown={event=>{
     if(event.key==='Enter'&&rows[current]){event.preventDefault();run(rows[current]);return;}
     if(!rows.length||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
     event.preventDefault();
     const next=event.key==='Home'?0:event.key==='End'?rows.length-1:(current+(event.key==='ArrowDown'?1:-1)+rows.length)%rows.length;
     setCurrent(next);
     document.getElementById(listId+'-'+next)?.scrollIntoView({block:'nearest'});
    }}/>
  </label>
  <button type="button" className="secondary-button compact" aria-pressed={reference} onClick={()=>{setCurrent(0);setReference(!reference);}}>{reference?'Show all commands':'Keyboard shortcuts'}</button>
  <div className="command-list" id={listId} role="listbox" aria-label="Commands">
   {rows.map((command,index)=><div id={listId+'-'+index} role="option" aria-selected={current===index} key={command.id} onPointerMove={()=>setCurrent(index)} onClick={()=>run(command)}>
    <span>{command.label}</span>{command.shortcut?<kbd>{command.shortcut}</kbd>:<ArrowRight size={14} aria-hidden="true"/>}
   </div>)}
  </div>
  {!rows.length&&<p className="form-note">No matching commands.</p>}
 </SettingsDialog>;
}
