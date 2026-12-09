import {useLayoutEffect,useRef,useState} from 'react';
import {workspaceBounds} from './workspace-sizing';
const key='openclaude.workspace.width',initial=430;
export function useWorkspaceResize(){
 const panel=useRef<HTMLElement>(null);const drag=useRef<{x:number;width:number}|null>(null);
 const [width,setWidth]=useState(()=>{try{const saved=Number(localStorage.getItem(key));return saved>=280?saved:initial;}catch{return initial;}});
 const bounds=()=>{
  const element=panel.current,parent=element?.parentElement,main=parent?.querySelector('.app-main');
  const other=[...(parent?.children??[])].filter(child=>child!==element&&child.classList.contains('artifact-panel')&&!child.classList.contains('embedded')).reduce((sum,child)=>sum+child.getBoundingClientRect().width,0);
  return workspaceBounds((parent?.getBoundingClientRect().right??window.innerWidth)-(main?.getBoundingClientRect().left??0)-other);
 };
 const resize=(value:number)=>{const {min,max}=bounds();setWidth(Math.round(Math.max(min,Math.min(max,value))));};
 const persist=(value:number)=>{try{localStorage.setItem(key,String(value));}catch{}};
 useLayoutEffect(()=>{const adjust=()=>setWidth(value=>{const {min,max}=bounds();return Math.round(Math.max(min,Math.min(max,value)));});adjust();const observer=new ResizeObserver(adjust);if(panel.current?.parentElement)observer.observe(panel.current.parentElement);const main=panel.current?.parentElement?.querySelector('.app-main');if(main)observer.observe(main);window.addEventListener('resize',adjust);return()=>{observer.disconnect();window.removeEventListener('resize',adjust);};},[]);
 const limits=bounds();
 const endDrag=(target?:HTMLElement,pointerId?:number)=>{
  if(!drag.current)return;
  drag.current=null;
  persist(Math.round(panel.current?.getBoundingClientRect().width??width));
  target?.classList.remove('resizing');
  document.body.style.cursor='';
  if(target&&pointerId!==undefined&&target.hasPointerCapture(pointerId))target.releasePointerCapture(pointerId);
 };
 const handle=<div className="workspace-resize-handle" role="separator" tabIndex={0} aria-label="Resize workspace" aria-orientation="vertical" aria-valuenow={width} aria-valuemin={limits.min} aria-valuemax={limits.max} title="Drag to resize · Double-click to reset"
  onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();const startWidth=panel.current?.getBoundingClientRect().width??width;drag.current={x:event.clientX,width:startWidth};event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.classList.add('resizing');document.body.style.cursor='col-resize';}}
  onPointerMove={event=>{if(drag.current)resize(drag.current.width+drag.current.x-event.clientX);}}
  onPointerUp={event=>endDrag(event.currentTarget,event.pointerId)}
  onPointerCancel={event=>endDrag(event.currentTarget,event.pointerId)}
  onLostPointerCapture={event=>endDrag(event.currentTarget)}
  onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const {min,max}=bounds();const step=event.shiftKey?80:20;const next=event.key==='Home'?min:event.key==='End'?max:width+(event.key==='ArrowLeft'?step:-step);resize(next);persist(Math.round(Math.max(min,Math.min(max,next))));}}
  onDoubleClick={()=>{resize(initial);persist(initial);}}><span/></div>;
 return {panel,width,handle};
}
