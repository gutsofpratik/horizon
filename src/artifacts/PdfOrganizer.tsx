import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Download,FileStack,RotateCw} from 'lucide-react';
import {api} from '../app/api';
import {SettingsDialog} from '../settings/SettingsDialog';

interface PdfFile {id:string;name:string;url?:string}
interface PdfInfo {pages:number;others:PdfFile[]}
const PAGE_SIZE=8;
const originalOrder=(pages:number)=>Array.from({length:pages},(_,index)=>index);

export function PdfOrganizer({file,conversationId,projectId,onOpen}:{file:PdfFile;conversationId?:string;projectId?:string;onOpen?:(file:PdfFile)=>void}){
 const [open,setOpen]=useState(false),[info,setInfo]=useState<PdfInfo>(),[order,setOrder]=useState<number[]>([]),[selected,setSelected]=useState<number[]>([]),[rotations,setRotations]=useState<Record<number,number>>({}),[offset,setOffset]=useState(0);
 const [images,setImages]=useState<Record<number,string>>({}),[merging,setMerging]=useState<string[]>([]),[confirm,setConfirm]=useState(false);
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[outputs,setOutputs]=useState<PdfFile[]>([]);
 const controllers=useRef<AbortController[]>([]);
 const urls=useRef<string[]>([]);
 const reset=()=>{
  controllers.current.forEach(controller=>controller.abort());controllers.current=[];
  urls.current.forEach(URL.revokeObjectURL);urls.current=[];
 };
 useEffect(()=>reset,[]);
 const url='/files/'+encodeURIComponent(file.id)+'/document-action';
 const run=<T,>(operation:Record<string,unknown>,signal:AbortSignal)=>api<T>(url,{method:'POST',signal,body:JSON.stringify({conversationId,projectId,operation})});
 const perform=async<T,>(task:string,operation:Record<string,unknown>,receive:(data:T)=>void)=>{
  const controller=new AbortController();controllers.current.push(controller);
  setBusy(task);setError('');
  try{const value=await run<T>(operation,controller.signal);if(!controller.signal.aborted)receive(value);}
  catch(fault){if(!controller.signal.aborted)setError((fault as Error).message);}
  finally{controllers.current=controllers.current.filter(item=>item!==controller);if(!controller.signal.aborted)setBusy('');}
 };
 const close=()=>{reset();setOpen(false);setBusy('');};
 const start=()=>{
  setOpen(true);setInfo(undefined);setImages({});setOrder([]);setSelected([]);setRotations({});setMerging([]);setConfirm(false);setOffset(0);setOutputs([]);
  void perform<PdfInfo>('Reading PDF',{action:'pdf-info'},value=>{setInfo(value);if(value.pages<=500)setOrder(originalOrder(value.pages));});
 };
 const shown=order.slice(offset,offset+PAGE_SIZE);
 const imageKey=shown.slice().sort((a,b)=>a-b).join(',');
 useEffect(()=>{
  if(!open||!imageKey)return;
  const controller=new AbortController();controllers.current.push(controller);
  const load=async()=>{
   for(const page of imageKey.split(',').map(Number)){
    if(controller.signal.aborted)return;
    if(Object.hasOwn(images,page))continue;
    try{
     const value=await run<{image:string}>({action:'pdf-thumbnail',page},controller.signal);
     if(controller.signal.aborted)return;
     const bytes=Uint8Array.from(atob(value.image),char=>char.charCodeAt(0));
     const blob=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));urls.current.push(blob);
     setImages(previous=>({...previous,[page]:blob}));
    }catch{if(!controller.signal.aborted)setImages(previous=>({...previous,[page]:''}));}
   }
  };
  void load();return()=>{controller.abort();controllers.current=controllers.current.filter(item=>item!==controller);};
 },[open,imageKey,url,conversationId,projectId]);
 const togglePage=(page:number)=>setSelected(previous=>previous.includes(page)?previous.filter(item=>item!==page):[...previous,page]);
 const changePosition=(index:number,delta:number)=>{
  setOrder(previous=>{const next=previous.slice(),target=index+delta;[next[index],next[target]]=[next[target],next[index]];return next;});
  if(index+delta<offset)setOffset(value=>Math.max(0,value-PAGE_SIZE));
  if(index+delta>=offset+PAGE_SIZE)setOffset(value=>value+PAGE_SIZE);
 };
 const save=(operation:Record<string,unknown>)=>{
  setOutputs([]);
  void perform<{files:PdfFile[]}>('Saving PDF',operation,result=>{
   if(!result.files.length){setError('GenOffice did not return a saved PDF.');return;}
   setOutputs(result.files);setConfirm(false);
  });
 };
 const kept=order.filter(index=>selected.includes(index));
 const removed=info?info.pages-order.length:0;
 const appliedRotations=order.flatMap(pageIndex=>rotations[pageIndex]?[{pageIndex,delta:rotations[pageIndex]}]:[]);
 const edited=removed>0||appliedRotations.length>0||order.some((page,index)=>page!==index);
 return <>
  <button type="button" className="icon-button" title="Organize PDF pages" aria-label="Organize PDF pages" onClick={start}><FileStack size={16}/></button>
  {open&&<SettingsDialog title="Organize PDF pages" onClose={close}>
   <p className="form-note">{file.name}</p>
   {busy&&<p role="status">{busy}…</p>}{error&&<p className="message-error" role="alert">{error}</p>}
   {info&&info.pages>500&&<p className="form-note">Page editing supports PDFs with up to 500 pages. This file has {info.pages} pages.</p>}
   {order.length>0&&<>
    <div className="pdf-page-grid">{shown.map((page,index)=><article className="pdf-page-card" key={page}>
     <label className="checkbox-label"><input type="checkbox" checked={selected.includes(page)} disabled={!!busy} onChange={()=>togglePage(page)}/>Page {page+1}</label>
     <div className="pdf-thumbnail">{images[page]?<img src={images[page]} alt={'Preview of source page '+(page+1)} style={{transform:'rotate('+(rotations[page]??0)+'deg)'}}/>:<small>{Object.hasOwn(images,page)?'Preview unavailable':'Rendering…'}</small>}</div>
     <div className="button-group">
      <button type="button" className="icon-button" aria-label={'Move page '+(page+1)+' earlier'} disabled={!!busy||offset+index===0} onClick={()=>changePosition(offset+index,-1)}><ArrowUp size={14}/></button>
      <button type="button" className="icon-button" aria-label={'Move page '+(page+1)+' later'} disabled={!!busy||offset+index===order.length-1} onClick={()=>changePosition(offset+index,1)}><ArrowDown size={14}/></button>
     </div>
    </article>)}</div>
    {order.length>PAGE_SIZE&&<div className="button-group pdf-page-controls">
     <button type="button" className="secondary-button compact" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-PAGE_SIZE))}>Previous</button>
     <span>{offset+1}–{Math.min(offset+PAGE_SIZE,order.length)} of {order.length}</span>
     <button type="button" className="secondary-button compact" disabled={offset+PAGE_SIZE>=order.length} onClick={()=>setOffset(offset+PAGE_SIZE)}>Next</button>
    </div>}
    <p className="form-note" aria-live="polite">{kept.length} selected{removed>0?' · '+removed+' removed from the draft':''}</p>
    <div className="button-group pdf-page-controls">
     <button type="button" className="secondary-button compact" disabled={!kept.length||!!busy} onClick={()=>setRotations(previous=>{const next={...previous};for(const id of kept)next[id]=((next[id]??0)+90)%360;return next;})}><RotateCw size={14}/>Rotate selected</button>
     <button type="button" className="secondary-button compact" disabled={!kept.length||!!busy||kept.length===order.length} onClick={()=>{const next=order.filter(page=>!selected.includes(page));setOrder(next);setOffset(Math.min(offset,Math.floor((next.length-1)/PAGE_SIZE)*PAGE_SIZE));setSelected([]);setConfirm(false);}}>Remove selected</button>
     <button type="button" className="secondary-button compact" disabled={!kept.length||!!busy} onClick={()=>save({action:'pdf-extract',pages:kept})}>Extract original pages</button>
     <button type="button" className="secondary-button compact" disabled={!edited||!!busy} onClick={()=>{setOrder(originalOrder(info!.pages));setRotations({});setSelected([]);setOffset(0);setConfirm(false);}}>Reset order</button>
    </div>
    {removed>0&&<label className="checkbox-label"><input type="checkbox" checked={confirm} onChange={event=>setConfirm(event.target.checked)}/>Remove {removed} {removed===1?'page':'pages'} from the saved copy</label>}
    <button type="button" className="primary-button compact" disabled={!!busy||!edited||removed>0&&!confirm} onClick={()=>save({action:'pdf-arrange',order,rotations:appliedRotations,confirmDelete:confirm})}>Save arranged copy</button>
   </>}
   {info&&info.others.length>0&&<details><summary>Merge workspace PDFs</summary>
    <p className="form-note">The original PDF comes first, followed by files in the order selected.</p>
    <div className="pdf-merge-list">{info.others.map(item=><label key={item.id} className="checkbox-label"><input type="checkbox" disabled={!!busy||merging.length===30&&!merging.includes(item.id)} checked={merging.includes(item.id)} onChange={event=>setMerging(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))}/>{item.name}{merging.includes(item.id)?' · '+(merging.indexOf(item.id)+2):''}</label>)}</div>
    <button type="button" className="secondary-button compact" disabled={!!busy||!merging.length} onClick={()=>save({action:'pdf-merge',ids:merging})}>Save merged PDF</button>
   </details>}
   {outputs.map(item=><div className="button-group" key={item.id}>
    <a className="secondary-button compact" href={item.url??'/api/files/'+encodeURIComponent(item.id)} download={item.name}><Download size={14}/>Download {item.name}</a>
    {onOpen&&<button type="button" className="secondary-button compact" onClick={()=>{close();onOpen(item);}}>Preview copy</button>}
   </div>)}
  </SettingsDialog>}
 </>;
}
