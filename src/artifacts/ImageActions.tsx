import {useState,useEffect,useRef} from 'react';
import {Crop,Download} from 'lucide-react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface Result {files:{id:string;name:string}[];dimensions?:{width:number;height:number};format?:string}
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
export function ImageActions({file,conversationId,projectId,onOpen}:{file:{id:string;name:string};conversationId?:string;projectId?:string;onOpen?:(file:{id:string;name:string})=>void}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [mode,setMode]=useState('crop'),[format,setFormat]=useState('png'),[ratio,setRatio]=useState('free');
 const [original,setOriginal]=useState({width:0,height:0}),[size,setSize]=useState({width:0,height:0});
 const [crop,setCrop]=useState({x:0,y:0,width:0,height:0}),[angle,setAngle]=useState(0);
 const [result,setResult]=useState<Result>(),[activeImage,setActiveImage]=useState(false);
 const cancellation=useRef<AbortController|undefined>(undefined);
 useEffect(()=>()=>cancellation.current?.abort(),[file.id]);
 const preview='/api/files/'+encodeURIComponent(file.id)+'/preview';
 const show=()=>{
  setOpen(true);setResult(undefined);setError('');setActiveImage(false);setMode('crop');setAngle(0);setRatio('free');
 };
 const adjust=(key:keyof typeof crop,value:number)=>{
  const next={...crop,[key]:Math.round(value)};
  next.x=clamp(next.x,0,original.width-1);next.y=clamp(next.y,0,original.height-1);
  const maxWidth=original.width-next.x,maxHeight=original.height-next.y;
  next.width=clamp(next.width,1,maxWidth);next.height=clamp(next.height,1,maxHeight);
  if(ratio!=='free'){
   const r=Number(ratio);
   if(key==='height')next.width=Math.min(maxWidth,Math.round(next.height*r));
   next.width=Math.max(1,Math.min(next.width,Math.floor(maxHeight*r)));
   next.height=Math.max(1,Math.round(next.width/r));
  }
  setCrop(next);
 };
 const changeRatio=(value:string)=>{
  setRatio(value);
  if(value==='free')return;
  const r=Number(value),width=Math.max(1,Math.min(crop.width,Math.floor((original.height-crop.y)*r)));
  setCrop({...crop,width,height:Math.max(1,Math.round(width/r))});
 };
 const apply=async()=>{
  setBusy(true);setResult(undefined);setError('');
  const controller=new AbortController();
  cancellation.current=controller;
  const operation=mode==='crop'?{action:'image-crop',format,box:[crop.x,crop.y,crop.x+crop.width,crop.y+crop.height]}
   :mode==='rotate'?{action:'image-rotate',format,angle}:{action:'image-resize',format,...size};
  try{
   const value=await api<Result>('/files/'+encodeURIComponent(file.id)+'/document-action',{method:'POST',signal:controller.signal,body:JSON.stringify({conversationId,projectId,operation})});
   if(!value.files.length)throw new Error('No image copy was saved.');
   if(!controller.signal.aborted)setResult(value);
  }catch(error){if(!controller.signal.aborted)setError((error as Error).message);}
  finally{if(cancellation.current===controller){cancellation.current=undefined;setBusy(false);}}
 };
 const close=()=>{cancellation.current?.abort();setBusy(false);setOpen(false);};
 if(!/\.(png|jpg|jpeg|webp|gif)$/i.test(file.name)||!conversationId&&!projectId)return null;
 return <>
  <button type="button" className="icon-button" aria-label="Edit image" title="Edit image" onClick={show}><Crop size={15}/></button>
  {open&&<SettingsDialog title="Edit image" onClose={close}>
   <p className="form-note">{file.name}{activeImage?' · '+original.width+' × '+original.height+' px':''}</p>
   <div className="image-edit-preview">
    <img src={preview} alt={file.name} style={{transform:mode==='rotate'?'rotate('+(-angle)+'deg)':undefined}} onLoad={event=>{
     const width=event.currentTarget.naturalWidth,height=event.currentTarget.naturalHeight;
     setOriginal({width,height});setSize({width,height});setCrop({x:0,y:0,width,height});setActiveImage(true);
    }} onError={()=>setError('Image preview could not be loaded.')}/>
    {activeImage&&mode==='crop'&&<span className="image-crop-overlay" aria-hidden="true" style={{left:crop.x/original.width*100+'%',top:crop.y/original.height*100+'%',width:crop.width/original.width*100+'%',height:crop.height/original.height*100+'%'}}/>}
   </div>
   {activeImage&&<form className="settings-edit-form" onSubmit={event=>{event.preventDefault();if(!busy)void apply();}}>
    <div className="conversation-search-filters">
     <label>Operation<select value={mode} disabled={busy} onChange={event=>setMode(event.target.value)}><option value="crop">Crop</option><option value="resize">Resize</option><option value="rotate">Rotate</option></select></label>
     <label>Output format<select value={format} disabled={busy} onChange={event=>setFormat(event.target.value)}><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option></select></label>
     {mode==='crop'&&<>
      <label>Aspect ratio<select value={ratio} onChange={event=>changeRatio(event.target.value)}><option value="free">Free</option><option value="1">1:1</option><option value={String(4/3)}>4:3</option><option value={String(16/9)}>16:9</option></select></label>
      {([['x','Left',0,original.width-1],['y','Top',0,original.height-1],['width','Crop width',1,original.width-crop.x],['height','Crop height',1,original.height-crop.y]] as const).map(([key,label,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} value={crop[key]} onChange={event=>adjust(key,Number(event.target.value))}/></label>)}
     </>}
     {mode==='resize'&&(['width','height'] as const).map(key=><label key={key}>{key==='width'?'Width (px)':'Height (px)'}<input type="number" required min={1} max={10000} value={size[key]} onChange={event=>setSize({...size,[key]:Number(event.target.value)})}/></label>)}
     {mode==='rotate'&&<label>Angle (degrees, counterclockwise)<input type="range" min={-180} max={180} value={angle} onChange={event=>setAngle(Number(event.target.value))}/><output>{angle}°</output></label>}
    </div>
    {error&&<p className="message-error" role="alert">{error}</p>}
    <button className="primary-button" disabled={busy}>{busy?'Saving…':'Save a new image'}</button>
   </form>}
   {!activeImage&&error&&<p className="message-error" role="alert">{error}</p>}
   {result?.files.map(output=><div key={output.id} className="settings-info-row"><div><strong>{output.name}</strong>{result.dimensions&&<small>{result.dimensions.width} × {result.dimensions.height} px · {result.format?.toUpperCase()}</small>}</div>{onOpen&&<button className="secondary-button compact" onClick={()=>{close();onOpen(output);}}>Open copy</button>}<a className="secondary-button compact" href={'/api/files/'+encodeURIComponent(output.id)} download={output.name}><Download size={14}/>Download</a></div>)}
  </SettingsDialog>}
 </>;
}
