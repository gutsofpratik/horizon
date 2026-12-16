import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,RotateCw} from 'lucide-react';
import {api} from '../app/api';

interface RenderedPage {page:number;image:string}
interface PreviewFile {id:string;name:string;contentHash?:string}
interface PreviewProps {file:PreviewFile;conversationId?:string;projectId?:string}

export function GenOfficePreview({file,conversationId,projectId}:PreviewProps){
 const [rendered,setRendered]=useState<RenderedPage>();
 const [requested,setRequested]=useState(1),[attempt,setAttempt]=useState(0),[lastPage,setLastPage]=useState<number>();
 const [rendering,setRendering]=useState(true),[error,setError]=useState('');
 const scroll=useRef<HTMLDivElement>(null);
 const page=rendered?.page??requested;

 useEffect(()=>{
  const abort=new AbortController();
  setError('');setRendering(true);
  api<RenderedPage>('/files/'+encodeURIComponent(file.id)+'/document-action',{
   method:'POST',signal:abort.signal,body:JSON.stringify({conversationId,projectId,operation:{action:'render-preview',page:requested}}),
  }).then(value=>{
   if(abort.signal.aborted)return;
   setRendered(value);
   if(scroll.current)scroll.current.scrollTop=0;
  }).catch(fault=>{
   if(abort.signal.aborted)return;
   const message=(fault as Error).message;
   if(requested>1&&/out of (?:bounds|range)|past the end/i.test(message)){
    setLastPage(requested-1);
    setError('There are no more pages.');
   }else setError(message);
  }).finally(()=>{if(!abort.signal.aborted)setRendering(false);});
  return()=>abort.abort();
 },[file.id,file.contentHash,conversationId,projectId,requested,attempt]);

 return <section className="genoffice-preview" aria-label={'GenOffice preview of '+file.name}>
  <header className="genoffice-preview-toolbar">
   <span>GenOffice preview</span>
   <div className="button-group" aria-label="Document navigation">
    <button type="button" className="icon-button" aria-label="Previous page" disabled={rendering||page<=1} onClick={()=>setRequested(page-1)}><ChevronLeft size={16}/></button>
    <span aria-live="polite">Page {page}</span>
    <button type="button" className="icon-button" aria-label="Next page" disabled={rendering||!rendered||page>=(lastPage??10000)} onClick={()=>{setRequested(page+1);setAttempt(value=>value+1);}}><ChevronRight size={16}/></button>
   </div>
  </header>
  {rendering&&<p className="genoffice-preview-status" role="status">Rendering page {requested}…</p>}
  {error&&<div className="genoffice-preview-status" role="status">
   <span>{error}</span>
   {lastPage===undefined&&<button type="button" className="secondary-button compact" onClick={()=>setAttempt(value=>value+1)}><RotateCw size={13}/>Retry preview</button>}
  </div>}
  <div className="genoffice-preview-pages" ref={scroll}>
   {rendered&&<img src={'data:image/png;base64,'+rendered.image} alt={file.name+' · page '+rendered.page} draggable={false}/>}
  </div>
 </section>;
}
