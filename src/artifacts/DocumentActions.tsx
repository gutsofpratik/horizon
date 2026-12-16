import {useEffect,useRef,useState} from 'react';
import {Download,FileOutput,Presentation,AudioLines} from 'lucide-react';
import {api,downloadText} from '../app/api';
import {PdfOrganizer} from './PdfOrganizer';
import {ImageActions} from './ImageActions';
import {SettingsDialog} from '../settings/SettingsDialog';

interface FileEntry {id:string;name:string;url?:string}
interface SlideText {id:string;name?:string;placeholder?:string;text:string;truncated?:boolean}
interface SpeechInfo {available:boolean;remote:boolean;processing:string;limitation?:string}
interface Transcript {text:string;segments?:{start:number;end:number;text:string}[];truncated?:boolean}
const stamp=(seconds:number,separator:string)=>{
 const value=new Date(Math.round(seconds*1000)).toISOString().slice(11,23);
 return value.replace('.',separator);
};
interface SlidePage {count:number;page:number;elements:SlideText[];notes?:string}
const convertible=/\.(pdf|md|markdown|html?|docx?|dot|odt|ott|hwp[x]?|xlsx?|xlsm|xlsb|csv|ods|ots|pptx?|odp|otp)$/i;

export function DocumentActions({file,conversationId,projectId,onOpen}:{file:FileEntry;conversationId?:string;projectId?:string;onOpen?:(file:FileEntry)=>void}){
 const [mode,setMode]=useState<'convert'|'slides'|'transcribe'>();
 const [speech,setSpeech]=useState<SpeechInfo>(),[transcript,setTranscript]=useState<Transcript>();
 const [formats,setFormats]=useState<string[]>([]),[target,setTarget]=useState(''),[name,setName]=useState('');
 const [page,setPage]=useState<SlidePage>(),[element,setElement]=useState(''),[text,setText]=useState('');
 const [confirm,setConfirm]=useState(false),[thumbnail,setThumbnail]=useState('');
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[outputs,setOutputs]=useState<FileEntry[]>([]);
 const [warnings,setWarnings]=useState<string[]>([]);
 const request=useRef<AbortController|undefined>(undefined);
 useEffect(()=>()=>request.current?.abort(),[file.id]);
 const audio=/\.(mp3|mp4|mpeg|mpga|m4a|wav|webm|ogg|flac)$/i.test(file.name);
 if(!conversationId&&!projectId)return null;
 if(!audio&&!convertible.test(file.name))return <ImageActions file={file} conversationId={conversationId} projectId={projectId} onOpen={onOpen}/>;
 const present=/\.pptx$/i.test(file.name);
 const operate=async<T,>(label:string,operation:Record<string,unknown>,accept:(result:T)=>void)=>{
  request.current?.abort();
  const controller=new AbortController();
  request.current=controller;
  setBusy(label);setError('');
  try{
   const result=await api<T>('/files/'+encodeURIComponent(file.id)+'/document-action',{method:'POST',signal:controller.signal,body:JSON.stringify({conversationId,projectId,operation})});
   if(!controller.signal.aborted)accept(result);
  }catch(error){if(!controller.signal.aborted)setError((error as Error).message);}
  finally{if(request.current===controller){request.current=undefined;setBusy('');}}
 };
 const loadSlide=(slide:number)=>{
  setThumbnail('');setElement('');setText('');setConfirm(false);
  void operate<SlidePage>('Reading slide',{action:'slide',slide},result=>{setPage(result);});
 };
 const open=(type:'convert'|'slides'|'transcribe')=>{
  setMode(type);setOutputs([]);setWarnings([]);setError('');setPage(undefined);setFormats([]);
  if(type==='slides')loadSlide(0);
  else if(type==='transcribe'){
   setSpeech(undefined);setTranscript(undefined);setConfirm(false);
   void operate<SpeechInfo>('Checking transcription settings',{action:'transcription-info'},setSpeech);
  }
  else void operate<{formats:string[]}>('Checking formats',{action:'formats'},result=>{
   setFormats(result.formats);
   setTarget(result.formats[0]??'');
   setName(file.name.replace(/\.[^.]+$/,'').slice(0,115)+'-converted');
  });
 };
 const close=()=>{
  request.current?.abort();
  request.current=undefined;
  setBusy('');setMode(undefined);
 };
 const save=(operation:Record<string,unknown>)=>{
  setOutputs([]);setWarnings([]);
  void operate<{files:FileEntry[];warnings?:{message?:string;code?:string}[]}>('Saving new copy',operation,result=>{
   if(!result.files.length){setError('The runtime did not return a saved file.');return;}
   setOutputs(result.files);
   setWarnings((result.warnings??[]).map(warning=>warning.message??warning.code??'The runtime reported a warning.'));
   setConfirm(false);
  });
 };
 const validSegments=transcript?.segments?.filter(item=>typeof item.text==='string'&&Number.isFinite(item.start)&&Number.isFinite(item.end)&&item.start>=0&&item.end>item.start&&item.end<=86400)??[];
 const exportTranscript=(format:'txt'|'srt'|'vtt')=>{
  if(!transcript)return;
  const filename=file.name.replace(/\.[^.]+$/,'')+'-transcript.'+format;
  const payload=format==='txt'?transcript.text:validSegments.map((item,index)=>[
   format==='srt'?String(index+1):'',stamp(item.start,format==='srt'?',':'.')+' --> '+stamp(item.end,format==='srt'?',':'.'),item.text.replaceAll('-->','→'),
  ].filter(Boolean).join('\n')).join('\n\n');
  downloadText(filename,(format==='vtt'?'WEBVTT\n\n':'')+payload,format==='vtt'?'text/vtt':'text/plain');
 };
 const selection=page?.elements.find(shape=>shape.id===element);
 return <>
  {convertible.test(file.name)&&<button type="button" className="icon-button" title="Convert file" aria-label="Convert file" onClick={()=>open('convert')}><FileOutput size={16}/></button>}
  {/\.pdf$/i.test(file.name)&&<PdfOrganizer file={file} conversationId={conversationId} projectId={projectId} onOpen={onOpen}/>}
  {audio&&<button type="button" className="icon-button" title="Transcribe file" aria-label="Transcribe file" onClick={()=>open('transcribe')}><AudioLines size={16}/></button>}
  {present&&<button type="button" className="icon-button" title="Edit slides" aria-label="Edit slides" onClick={()=>open('slides')}><Presentation size={16}/></button>}
  {mode&&<SettingsDialog title={mode==='convert'?'Convert file':mode==='slides'?'Presentation slides':'Transcribe audio'} onClose={close}>
   <p className="form-note">{file.name}</p>
   {busy&&<p role="status">{busy}…</p>}
   {error&&<p className="message-error" role="alert">{error}</p>}
   {mode==='transcribe'&&speech&&<div className="settings-edit-form">
    <p>{speech.processing}</p>
    {speech.limitation&&<p className="form-note">{speech.limitation}</p>}
    {speech.remote&&speech.available&&<label className="checkbox-label"><input type="checkbox" checked={confirm} onChange={event=>setConfirm(event.target.checked)}/>Send this file to {speech.processing} for transcription</label>}
    {!speech.remote&&speech.available&&<p className="form-note">Use a 16-bit PCM WAV recording up to two minutes.</p>}
    <div className="button-group"><button className="primary-button" disabled={!!busy||!speech.available||speech.remote&&!confirm} onClick={()=>{
     setTranscript(undefined);
     void operate<Transcript>('Transcribing',{action:'transcribe',confirmProvider:confirm},setTranscript);
    }}>Transcribe file</button>{busy==='Transcribing'&&<button type="button" className="secondary-button" onClick={()=>{request.current?.abort();setBusy('');}}>Cancel transcription</button>}</div>
    {transcript&&<><pre className="artifact-duplicate-source">{transcript.text||'No speech was recognized.'}</pre>{transcript.truncated&&<p className="form-note">The provider response exceeded the transcript size limit.</p>}
     <div className="button-group">{(['txt',...(validSegments.length?['srt','vtt']:[])] as ('txt'|'srt'|'vtt')[]).map(format=><button className="secondary-button compact" key={format} onClick={()=>exportTranscript(format)}><Download size={14}/>{format.toUpperCase()}</button>)}</div>
    </>}
   </div>}
   {mode==='convert'?(formats.length>0?<form className="settings-edit-form" onSubmit={event=>{
    event.preventDefault();if(name.trim()&&target)save({action:'convert',target,outputName:name.trim().toLowerCase().endsWith('.'+target)?name.trim():name.trim()+'.'+target});
   }}>
    <label>Output format<select value={target} disabled={!!busy} onChange={event=>setTarget(event.target.value)}>{formats.map(format=><option key={format} value={format}>{format.toUpperCase()}</option>)}</select></label>
    <label>Output filename<input required maxLength={125} disabled={!!busy} value={name} onChange={event=>setName(event.target.value)}/></label>
    <button className="primary-button" disabled={!!busy||!name.trim()}>Convert to {target.toUpperCase()}</button>
   </form>:!busy&&!error&&<p className="form-note">The installed GenOffice runtime has no conversion route for this file.</p>):mode==='slides'&&page&&<div className="settings-edit-form">
    <div className="button-group">
     <button type="button" className="secondary-button compact" disabled={!!busy||page.page===0} onClick={()=>loadSlide(page.page-1)}>Previous slide</button>
     <label>Slide<select value={page.page} disabled={!!busy} onChange={event=>loadSlide(Number(event.target.value))}>{Array.from({length:Math.min(10000,page.count)},(_,index)=><option key={index} value={index}>{index+1}</option>)}</select></label>
     <button type="button" className="secondary-button compact" disabled={!!busy||page.page+1>=page.count} onClick={()=>loadSlide(page.page+1)}>Next slide</button>
    </div>
    {thumbnail?<img className="office-slide-thumbnail" alt={'Slide '+(page.page+1)} src={'data:image/png;base64,'+thumbnail}/>:<button type="button" className="secondary-button" disabled={!!busy} onClick={()=>void operate<{image:string}>('Rendering preview',{action:'slide-render',slide:page.page},result=>setThumbnail(result.image))}>Render slide preview</button>}
    {page.elements.length>0&&<label>Text element<select value={element} disabled={!!busy} onChange={event=>{const shape=page.elements.find(item=>item.id===event.target.value);setElement(event.target.value);setText(shape?.text??'');}}>
     <option value="">Choose text or a title</option>{page.elements.map(shape=><option value={shape.id} key={shape.id}>{(shape.name||shape.placeholder||'Text')+' · '+shape.text.slice(0,60)}</option>)}
    </select></label>}
    {selection&&<><label>Slide text<textarea rows={5} maxLength={15000} value={text} disabled={!!busy||selection.truncated} onChange={event=>setText(event.target.value)}/></label><button type="button" className="primary-button" disabled={!!busy||selection.truncated||text===selection.text} onClick={()=>save({action:'slide-edit',slide:page.page,element,text})}>Save text in a new copy</button></>}
    {page.notes&&<details><summary>Speaker notes</summary><p>{page.notes}</p></details>}
    {confirm?<div><p>Remove slide {page.page+1} from the new copy? The source stays unchanged.</p><div className="button-group"><button className="secondary-button compact" disabled={!!busy} onClick={()=>setConfirm(false)}>Cancel</button><button className="secondary-button compact danger" disabled={!!busy} onClick={()=>save({action:'slide-delete',slide:page.page,confirm:true})}>Delete slide in copy</button></div></div>
     :<button type="button" className="secondary-button" disabled={!!busy||page.count<2} onClick={()=>setConfirm(true)}>Delete selected slide</button>}
   </div>}
   {warnings.length>0&&<ul className="form-note">{warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul>}
   {outputs.map(output=><div key={output.id} className="settings-info-row"><strong>{output.name}</strong>
    {onOpen&&<button className="secondary-button compact" onClick={()=>{close();onOpen(output);}}>Open copy</button>}
    <a className="secondary-button compact" download={output.name} href={'/api/files/'+encodeURIComponent(output.id)}><Download size={14}/>Download</a>
   </div>)}
  </SettingsDialog>}
 </>;
}
