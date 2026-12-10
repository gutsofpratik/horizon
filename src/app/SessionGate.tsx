import {useCallback,useEffect,useState,type ReactNode} from 'react';
import {api} from './api';
import {HorizonLoading} from './RuntimeReady';
import {isDesktopEdition} from '../platform/edition';
export function SessionGate({children}:{children:ReactNode}){
 const [ready,setReady]=useState(false),[checking,setChecking]=useState(true),[needsToken,setNeedsToken]=useState(false),[token,setToken]=useState(''),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false);
 const retry=useCallback(()=>{setChecking(true);setError('');setAttempt(count=>count+1);},[]);
 useEffect(()=>{
  let active=true;
  api('/session').then(async value=>{
   if(!active)return;
   if(!isDesktopEdition&&value.desktopManaged){
    setError('Start the Horizon web server and try again. This address is using the desktop backend.');
    return;
   }
   const allowed=Boolean(value.authenticated||value.requiresToken===false);
   if(allowed&&value.desktopManaged){try{await api('/profiles/status');}catch{}}
   if(!active)return;
   setNeedsToken(isDesktopEdition&&!allowed);
   setReady(allowed);
   if(!allowed&&!isDesktopEdition)setError('This web server requires an authenticated session. Check the server access configuration.');
  }).catch(error=>{if(!active)return;setNeedsToken(false);setError(error.message);})
   .finally(()=>{if(active)setChecking(false);});
  return()=>{active=false;};
 },[attempt]);
 if(checking)return <HorizonLoading/>;
 if(ready)return <>{children}</>;
 if(!isDesktopEdition||!needsToken)return <HorizonLoading title="Connecting to Horizon"><p role="alert">{error}</p><button className="secondary-button" onClick={retry}>Retry</button></HorizonLoading>;
 return <div className="modal-backdrop"><form className="dialog" style={{width:420,padding:28}} onSubmit={async event=>{event.preventDefault();setBusy(true);setError('');try{await api('/session',{method:'POST',headers:{Authorization:'Bearer '+token.trim()}});setToken('');setReady(true);}catch(error){setError((error as Error).message);}finally{setBusy(false);}}}><h2>Unlock Horizon</h2><p>Enter your host access token configured via <code>OPENCLAUDE_HOST_TOKEN</code> or <code>host-access.json</code>. Desktop signs in through its native host.</p><label>Access token<input type="password" autoComplete="off" value={token} onChange={event=>setToken(event.target.value)} required/></label>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Connecting…':'Continue'}</button></form></div>;
}
