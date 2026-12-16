import {BrowserAnnotation} from './BrowserAnnotation';
import {useEffect,useRef,useState} from 'react';import {ArrowLeft,ArrowRight,RotateCw,Plus,X,Globe,Loader2} from 'lucide-react';import {api} from '../app/api';
export function WebBrowser({onError,conversationId,navigation,onNavigationHandled,embedded=false,fitViewport=false,onBrowserState,actionRef}:any){const [temporary]=useState(()=>crypto.randomUUID());const owner=conversationId??'manual-workspace';const [address,setAddress]=useState('https://www.google.com');const [state,setState]=useState<any>({tabs:[]});const [busy,setBusy]=useState(false);const focused=useRef(false);const wheel=useRef<ReturnType<typeof setTimeout>|null>(null);const wheelAmount=useRef(0);const live=useRef(true);const busyRef=useRef(false);const queue=useRef<Promise<any>>(Promise.resolve());const pending=useRef(0);const actionRevision=useRef(0);const ownerRef=useRef(owner);ownerRef.current=owner;
 const surface=useRef<HTMLDivElement>(null);
 const latest=useRef(state);latest.current=state;
 useEffect(()=>{let disposed=false,reading=false;live.current=true;const read=async()=>{if(reading||busyRef.current)return;reading=true;const revision=actionRevision.current;try{const value=await api('/browser/'+owner);if(!disposed&&revision===actionRevision.current){setState(value);if(!focused.current&&value.url)setAddress(value.url);}}catch(error){if(!disposed&&revision===actionRevision.current)onError((error as Error).message);}finally{reading=false;}};void read();const timer=setInterval(read,1200);return()=>{disposed=true;live.current=false;clearInterval(timer);if(wheel.current)clearTimeout(wheel.current);};},[owner]);
 const perform=async(args:any)=>{actionRevision.current++;pending.current++;busyRef.current=true;setBusy(true);const operation=queue.current.catch(()=>{}).then(()=>api('/browser/'+owner,{method:'POST',body:JSON.stringify(args)}));queue.current=operation;try{const result=await operation;if(live.current&&ownerRef.current===owner){setState(result);if(result.url&&!focused.current)setAddress(result.url);}}catch(error){onError((error as Error).message);}finally{pending.current--;if(!pending.current){busyRef.current=false;setBusy(false);}}};
 const handled=useRef('');useEffect(()=>{if(!navigation||handled.current===navigation.id)return;handled.current=navigation.id;if(navigation.alreadyOpen){onNavigationHandled?.(navigation.id);return;}focused.current=false;setAddress(navigation.url);void perform({action:'open',url:navigation.url,newTab:true}).finally(()=>onNavigationHandled?.(navigation.id));},[navigation?.id]);
 useEffect(()=>{
  const node=surface.current;
  if(!fitViewport||!state.resizableViewport||!state.activeId||!node)return;
  const tabId=state.activeId;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const resize=()=>{
   clearTimeout(timer);
   timer=setTimeout(()=>{
    if(latest.current.activeId!==tabId)return;
    const {clientWidth,clientHeight}=node;
    if(!clientWidth||!clientHeight)return;
    const scale=Math.min(1,2560/clientWidth,1600/clientHeight);
    const width=Math.max(240,Math.floor(clientWidth*scale));
    const height=Math.max(240,Math.floor(clientHeight*scale));
    if(width!==latest.current.width||height!==latest.current.height)void perform({action:'viewport',tabId,width,height});
   },150);
  };
  const observer=new ResizeObserver(resize);
  observer.observe(node);resize();
  return()=>{observer.disconnect();clearTimeout(timer);};
 },[fitViewport,state.activeId,state.resizableViewport,owner]);
 useEffect(()=>{onBrowserState?.({state,busy});},[state,busy]);
 useEffect(()=>{if(actionRef)actionRef.current=perform;});
 return <div className={'native-browser web-browser'+(embedded?' embedded':'')}>{!embedded&&<><div className="native-browser-tabs">{state.tabs.map((tab:any)=><div key={tab.id} className={state.activeId===tab.id?'selected':''}><button onClick={()=>perform({action:'select',tabId:tab.id})}>{tab.title||tab.url}</button><button aria-label="Close browser tab" onClick={()=>perform({action:'close',tabId:tab.id})}><X size={12}/></button></div>)}<button aria-label="New browser tab" disabled={busy} onClick={()=>perform({action:'open',url:'https://www.google.com',newTab:true})}><Plus size={15}/></button></div><form className="native-browser-toolbar" onSubmit={event=>{event.preventDefault();focused.current=false;perform({action:'open',url:/^https?:\/\//i.test(address)?address:'https://'+address});}}><button type="button" aria-label="Browser back" disabled={busy||!state.canGoBack} onClick={()=>perform({action:'back'})}><ArrowLeft size={15}/></button><button type="button" aria-label="Browser forward" disabled={busy||!state.canGoForward} onClick={()=>perform({action:'forward'})}><ArrowRight size={15}/></button><button type="button" aria-label="Reload browser" disabled={busy||!state.activeId} onClick={()=>perform({action:'reload'})}><RotateCw size={15}/></button><input aria-label="Browser address" value={address} onFocus={()=>focused.current=true} onBlur={()=>focused.current=false} onChange={event=>setAddress(event.target.value)}/><button type="submit" disabled={busy}>{busy?<Loader2 size={14} className="spin"/>:'Go'}</button><BrowserAnnotation conversationId={conversationId} tabId={state.activeId} onError={onError}/></form></>}<div ref={surface} className="web-browser-content" aria-busy={busy&&!state.image} tabIndex={state.image?0:-1} aria-label="Web browser page" onKeyDown={event=>{if(!state.image||event.key==='Tab'||event.key==='Escape')return;event.preventDefault();const key=event.key===' '?'Space':event.key;perform(event.key.length===1&&!event.ctrlKey&&!event.metaKey?{action:'type',text:event.key}:{action:'key',key:[event.ctrlKey?'Control':null,event.altKey?'Alt':null,event.shiftKey?'Shift':null,key].filter(Boolean).join('+')});}} onWheel={event=>{if(!state.image)return;wheelAmount.current+=event.deltaY;if(wheel.current)clearTimeout(wheel.current);wheel.current=setTimeout(()=>{const amount=Math.max(-2000,Math.min(2000,wheelAmount.current));wheelAmount.current=0;perform({action:'scroll',amount});},120);}}>{state.image?<img src={'data:image/jpeg;base64,'+state.image} alt={state.tabs.find((tab:any)=>tab.id===state.activeId)?.title??'Browser page'} draggable={false} onClick={event=>{if(busy)return;const rect=event.currentTarget.getBoundingClientRect();event.currentTarget.parentElement?.focus();
 const scale=Math.min(rect.width/state.width,rect.height/state.height);
 if(!Number.isFinite(scale)||scale<=0)return;
 const x=(event.clientX-rect.left-(rect.width-state.width*scale)/2)/scale;
 const y=(event.clientY-rect.top-(rect.height-state.height*scale)/2)/scale;
 if(x<0||x>=state.width||y<0||y>=state.height)return;
 perform({action:'click',x,y,...(state.resizableViewport?{tabId:state.activeId}:{})});}}/>:<div className="panel-empty"><Globe size={30}/><p>{busy?'Opening page…':'Open a website to view it here.'}</p></div>}</div></div>;
}
