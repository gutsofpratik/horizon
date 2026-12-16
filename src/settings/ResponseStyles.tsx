import {useState} from 'react';
import {availableStyles,type ResponseStyleSettings} from '../../packages/contracts/src/response-styles';

const empty:ResponseStyleSettings={defaultId:'balanced',custom:[]};
export function ResponseStyles({config,onChange}:{config?:ResponseStyleSettings;onChange:(value:ResponseStyleSettings)=>Promise<unknown>|void}){
 const data=config??empty;
 const [id,setId]=useState<string>(),[title,setTitle]=useState(''),[instructions,setInstructions]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const save=async(value:ResponseStyleSettings,done?:()=>void)=>{
  setBusy(true);setError('');
  try{const saved=await onChange(value);if(saved===false)throw new Error('The style settings could not be saved.');done?.();}catch(fault){setError((fault as Error).message);}finally{setBusy(false);}
 };
 return <section className="settings-edit-form">
  <h3>Response styles</h3>
  <label>Profile default<select value={data.defaultId} disabled={busy} onChange={event=>void save({...data,defaultId:event.target.value})}>{availableStyles(data).map(style=><option value={style.id} key={style.id}>{style.title}</option>)}</select></label>
  {data.custom.map(style=><div className="setting-row" key={style.id}>
   <div><strong>{style.title}</strong><p className="form-note">{style.instructions}</p></div>
   <div className="button-group">
    <button type="button" className="secondary-button compact" disabled={busy} onClick={()=>{setId(style.id);setTitle(style.title);setInstructions(style.instructions);}}>Edit</button>
    <button type="button" className="secondary-button compact" disabled={busy} onClick={()=>void save({defaultId:data.defaultId===style.id?'balanced':data.defaultId,custom:data.custom.filter(item=>item.id!==style.id)},()=>{if(id===style.id)setId(undefined);})}>Remove</button>
   </div>
  </div>)}
  {id!==undefined?<form className="settings-edit-form" onSubmit={event=>{
   event.preventDefault();
   if(!title.trim()||!instructions.trim())return;
   const style={id:id||crypto.randomUUID(),title:title.trim(),instructions:instructions.trim()};
   const custom=id?data.custom.map(item=>item.id===id?style:item):[...data.custom,style];
   void save({...data,custom},()=>setId(undefined));
  }}>
   <label>Style name<input required maxLength={60} value={title} onChange={event=>setTitle(event.target.value)}/></label>
   <label>Tone, length and formatting<textarea required rows={4} maxLength={800} value={instructions} onChange={event=>setInstructions(event.target.value)}/></label>
   <div className="button-group"><button className="primary-button compact" disabled={busy}>Save style</button><button type="button" className="secondary-button compact" disabled={busy} onClick={()=>setId(undefined)}>Cancel</button></div>
  </form>:<button type="button" className="secondary-button compact" disabled={busy||data.custom.length>=20} onClick={()=>{setId('');setTitle('');setInstructions('');}}>New style</button>}
  {error&&<p className="message-error" role="alert">{error}</p>}
 </section>;
}
