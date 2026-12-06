import {useEffect,useState,type ReactNode} from 'react';
import {HorizonMark} from '../components/HorizonMark';
import {api} from './api';
import {isDesktopEdition} from '../platform/edition';

export function HorizonLoading({title='Opening Horizon',children}:{title?:string;children?:ReactNode}){
 return <main className="horizon-startup" aria-label={title}>
  <div className="horizon-startup-content">
   <div className="startup-brand"><HorizonMark size={40}/><h1>Horizon</h1></div>
   {children}
  </div>
 </main>;
}

export function RuntimeReady({children}:{children:ReactNode}){
 const [ready,setReady]=useState(!isDesktopEdition);
 useEffect(()=>{
  if(!isDesktopEdition)return;
  const abort=new AbortController();
  void api('/runtime/startup',{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(360000)])})
   .catch(()=>{})
   .finally(()=>{if(!abort.signal.aborted)setReady(true);});
  return ()=>abort.abort();
 },[]);
 return ready?<>{children}</>:<HorizonLoading/>;
}
