import {useState} from 'react';
import {SlidersHorizontal} from 'lucide-react';
import {SettingsDialog} from '../settings/SettingsDialog';
import {researchSourcePolicy,type ResearchSourcePolicy} from '../../packages/contracts/src/research-policy';

const split=(value:string)=>value.split(/[\s,]+/).filter(Boolean);
export function ResearchScope({value,onSave}:{value?:ResearchSourcePolicy;onSave:(value?:ResearchSourcePolicy)=>void}){
 const [open,setOpen]=useState(false),[error,setError]=useState('');
 const [max,setMax]=useState(''),[include,setInclude]=useState(''),[exclude,setExclude]=useState('');
 const count=(value?.include.length??0)+(value?.exclude.length??0);
 return <>
  <button type="button" className="icon-button" aria-label="Research source limits" title="Research source limits" onClick={event=>{
   event.stopPropagation();
   setMax(value?.maxSources?String(value.maxSources):'');setInclude(value?.include.join('\n')??'');setExclude(value?.exclude.join('\n')??'');setError('');setOpen(true);
  }}><SlidersHorizontal size={14}/></button>
  {(count>0||value?.maxSources)&&<small className="research-scope-caption">{[value?.maxSources?'Up to '+value.maxSources+' sources':null,count?count+' domain filter'+(count===1?'':'s'):null].filter(Boolean).join(' · ')}</small>}
  {open&&<SettingsDialog title="Research source limits" onClose={()=>setOpen(false)}>
   <form className="settings-edit-form" onClick={event=>event.stopPropagation()} onSubmit={event=>{
    event.preventDefault();
    const result=researchSourcePolicy.safeParse({maxSources:max?Number(max):undefined,include:split(include),exclude:split(exclude)});
    if(!result.success){setError(result.error.issues[0].message);return;}
    onSave(result.data);
    setOpen(false);
   }}>
    <label>Maximum sources<input type="number" min={1} max={200} value={max} onChange={event=>setMax(event.target.value)} placeholder="Use the research default"/></label>
    <label>Only include these domains<textarea rows={3} value={include} onChange={event=>setInclude(event.target.value)} placeholder="example.org"/></label>
    <label>Exclude these domains<textarea rows={3} value={exclude} onChange={event=>setExclude(event.target.value)} placeholder="example.com"/></label>
    <p className="form-note">Separate domains with a comma or a new line. Subdomains are included in the rule. Exclusions take priority.</p>
    {error&&<p className="message-error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={()=>{onSave(undefined);setOpen(false);}}>Reset</button><button className="primary-button">Apply limits</button></div>
   </form>
  </SettingsDialog>}
 </>;
}
