import {useEffect,useRef,useState} from 'react';
import {Mic,Square} from 'lucide-react';
import {ChoiceSelect} from './ChoiceSelect';

export async function openDictationMicrophone(deviceId?:string,onFallback?:()=>void){
 if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone access is unavailable in this session.');
 try{return await navigator.mediaDevices.getUserMedia({audio:deviceId?{deviceId:{exact:deviceId}}:true});}
 catch(error){
  const name=(error as Error).name;
  if(name==='NotAllowedError'||name==='SecurityError')throw new Error('Microphone access was denied. Check your browser or Windows privacy settings.');
  if(!deviceId||!['OverconstrainedError','NotFoundError','NotReadableError'].includes(name))throw error;
  onFallback?.();
  return navigator.mediaDevices.getUserMedia({audio:true});
 }
}

interface TestSession {cancelled:boolean;stream?:MediaStream;context?:AudioContext;timer?:ReturnType<typeof setTimeout>;frames?:number}

export function MicrophoneSettings({deviceId,onChange}:{deviceId?:string;onChange:(value:string)=>void}){
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[busy,setBusy]=useState(false),[active,setActive]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[level,setLevel]=useState(0);
 const session=useRef<TestSession|undefined>(undefined);
 const list=async()=>setDevices((await navigator.mediaDevices?.enumerateDevices?.()??[]).filter(device=>device.kind==='audioinput'&&device.deviceId&&device.deviceId!=='default'&&device.deviceId!=='communications'));
 const release=()=>{
  const item=session.current;
  if(!item)return;
  session.current=undefined;
  item.cancelled=true;
  clearTimeout(item.timer);
  if(item.frames!==undefined)cancelAnimationFrame(item.frames);
  item.stream?.getTracks().forEach(track=>track.stop());
  void item.context?.close().catch(()=>{});
 };
 const stop=()=>{release();setActive(false);setBusy(false);setLevel(0);};
 useEffect(()=>{
  const refresh=()=>void list().catch(()=>{});
  refresh();
  navigator.mediaDevices?.addEventListener('devicechange',refresh);
  return ()=>{navigator.mediaDevices?.removeEventListener('devicechange',refresh);release();};
 },[]);
 const start=async()=>{
  if(session.current)return;
  setBusy(true);setError('');setNotice('');
  const item:TestSession={cancelled:false};
  session.current=item;
  try{
   const stream=await openDictationMicrophone(deviceId,()=>setNotice('The selected microphone is unavailable. Testing the system default.'));
   if(item.cancelled){stream.getTracks().forEach(track=>track.stop());return;}
   item.stream=stream;
   void list().catch(()=>{});
   const context=new AudioContext();
   item.context=context;
   await context.resume();
   if(item.cancelled)return;
   const source=context.createMediaStreamSource(stream),analyser=context.createAnalyser();
   source.connect(analyser);
   const samples=new Float32Array(analyser.fftSize);
   const measure=()=>{
    if(item.cancelled)return;
    analyser.getFloatTimeDomainData(samples);
    setLevel(Math.min(1,5*Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length)));
    item.frames=requestAnimationFrame(measure);
   };
   measure();
   item.timer=setTimeout(stop,10000);
   setActive(true);
  }catch(error){if(!item.cancelled){stop();setError((error as Error).message);}}
  finally{if(!item.cancelled)setBusy(false);}
 };
 return <div className="microphone-settings">
  <label>Dictation microphone<ChoiceSelect aria-label="Dictation microphone" value={deviceId??''} disabled={busy||active} onChange={(event:any)=>onChange(event.target.value)}>
   <option value="">System default</option>
   {deviceId&&!devices.some(item=>item.deviceId===deviceId)&&<option value={deviceId}>Saved microphone unavailable</option>}
   {devices.map((item,index)=><option key={item.deviceId} value={item.deviceId}>{item.label||'Microphone '+(index+1)}</option>)}
  </ChoiceSelect></label>
  <div className="button-group"><button type="button" className="secondary-button compact" disabled={busy} onClick={()=>active?stop():void start()}>{active?<Square size={14}/>:<Mic size={14}/>} {busy?'Opening microphone…':active?'Stop test':'Test microphone'}</button>
   {active&&<meter min={0} max={1} value={level} aria-label="Microphone input level"/>}
  </div>
  {notice&&<p role="status" className="form-note">{notice}</p>}
  {error&&<p role="alert" className="message-error">{error}</p>}
 </div>;
}
