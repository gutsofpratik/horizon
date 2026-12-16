import {useEffect,useRef,useState} from 'react';
import {Bell,Check,CheckCheck,X} from 'lucide-react';
import {api} from './api';

interface Notification {
 id:string;
 title:string;
 message:string;
 conversationId?:string;
 createdAt?:string;
 read:boolean;
}

export function Notifications({onOpen}:{onOpen:(id:string)=>void|Promise<void>}){
 const [items,setItems]=useState<Notification[]>([]);
 const [open,setOpen]=useState(false),[filter,setFilter]=useState<'unread'|'read'>('unread');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0);
 const button=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null);
 const refresh=async()=>{
  const version=++generation.current;
  try{
   const result=await api<{notifications:Notification[]}>('/notifications');
   if(generation.current===version)setItems(result.notifications);
  }catch{ /* Keep the existing history visible while the connection recovers. */ }
 };
 useEffect(()=>{
  void refresh();
  const timer=setInterval(()=>void refresh(),5000);
  return ()=>{generation.current++;clearInterval(timer);};
 },[]);
 const dismiss=()=>{setOpen(false);button.current?.focus();};
 useEffect(()=>{if(open){close.current?.focus();void refresh();}},[open]);
 const markRead=async(id?:string)=>{
  ++generation.current;
  setBusy(true);
  setError('');
  try{
   await api(id?'/notifications/'+encodeURIComponent(id)+'/read':'/notifications/read-all',{method:'POST'});
   ++generation.current;
   setItems(previous=>previous.map(item=>!id||item.id===id?{...item,read:true}:item));
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 const unread=items.filter(item=>!item.read).length;
 const visible=items.filter(item=>item.read===(filter==='read'));
 if(unread===0&&!open)return null;
 return <aside className="notification-inbox" aria-label="Notifications" onKeyDown={event=>{if(event.key==='Escape'&&open){event.stopPropagation();dismiss();}}}>
  <button ref={button} type="button" className="secondary-button compact" aria-expanded={open} aria-label={'Notifications, '+unread+' unread'} onClick={()=>open?dismiss():setOpen(true)}><Bell size={16}/>{unread>0&&<span>{unread}</span>}</button>
  {open&&<section className="notification-inbox-panel" aria-labelledby="notification-inbox-title">
   <header><strong id="notification-inbox-title">Notifications</strong><button ref={close} className="icon-button" aria-label="Close notifications" onClick={dismiss}><X size={16}/></button></header>
   <div className="button-group notification-inbox-controls">
    <button type="button" className="secondary-button compact" aria-pressed={filter==='unread'} onClick={()=>setFilter('unread')}>Unread ({unread})</button>
    <button type="button" className="secondary-button compact" aria-pressed={filter==='read'} onClick={()=>setFilter('read')}>Read</button>
    <button type="button" className="secondary-button compact" disabled={busy||!unread} onClick={()=>void markRead()}><CheckCheck size={14}/>Mark all read</button>
   </div>
   {error&&<p className="message-error" role="alert">{error}</p>}
   <div className="notification-inbox-list">{visible.length===0?<p className="form-note">{filter==='unread'?'You’re all caught up.':'No read notifications.'}</p>:visible.map(item=><article key={item.id}>
    <header><strong>{item.title}</strong>{!item.read&&<button type="button" className="icon-button" aria-label={'Mark '+item.title+' as read'} disabled={busy} onClick={()=>void markRead(item.id)}><Check size={16}/></button>}</header>
    <p>{item.message}</p>
    {item.createdAt&&<time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>}
    {item.conversationId&&<button type="button" className="secondary-button compact" onClick={()=>{dismiss();void onOpen(item.conversationId!);}}>Open chat</button>}
   </article>)}</div>
  </section>}
 </aside>;
}
