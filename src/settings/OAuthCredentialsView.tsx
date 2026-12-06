import {useEffect,useState} from 'react';
import {CheckCircle2,Copy,ExternalLink,KeyRound,ShieldCheck,Trash2} from 'lucide-react';
import {api} from '../app/api';
import {openConnectorAuthorization} from '../app/ConnectorsView';

export function OAuthCredentialsView({onError}:any){
 const [items,setItems]=useState<any[]>([]);
 const [drafts,setDrafts]=useState<Record<string,{clientId:string;clientSecret:string;apiKey:string;selectedScopes:string[]}>>({});
 const [expanded,setExpanded]=useState<string>('google');
 const [busy,setBusy]=useState('');
 const [notice,setNotice]=useState('');
 const [copied,setCopied]=useState(false);

 const redirectUri=`${window.location.origin}/api/connectors/oauth/callback`;

 const load=async()=>{
  const list=await api('/oauth-credentials');
  const arr=Array.isArray(list)?list:[];
  setItems(arr);
  setDrafts(prev=>{
   const next={...prev};
   for(const item of arr){
    if(!next[item.id]){
     next[item.id]={
      clientId:item.clientId??'',
      clientSecret:'',
      apiKey:'',
      selectedScopes:item.selectedScopes??[]
     };
    }else{
     next[item.id]={
      ...next[item.id],
      clientId:next[item.id].clientId||item.clientId||'',
      selectedScopes:next[item.id].selectedScopes?.length?next[item.id].selectedScopes:(item.selectedScopes??[])
     };
    }
   }
   return next;
  });
 };

 useEffect(()=>{void load().catch(e=>onError?.(e.message));},[]);

 useEffect(()=>{
  const onFocus=()=>{void load().catch(()=>{});};
  window.addEventListener('focus',onFocus);
  return()=>window.removeEventListener('focus',onFocus);
 },[]);

 const copyRedirect=async()=>{
  try{
   await navigator.clipboard.writeText(redirectUri);
   setCopied(true);
   setTimeout(()=>setCopied(false),1800);
  }catch{}
 };

 const saveProvider=async(item:any)=>{
  const d=drafts[item.id];
  if(!d)return;
  setBusy(item.id);
  setNotice('');
  try{
   await api('/oauth-credentials/'+encodeURIComponent(item.id),{
    method:'POST',
    body:JSON.stringify({
     clientId:d.clientId.trim(),
     ...(d.clientSecret.trim()?{clientSecret:d.clientSecret.trim()}:{}),
     ...(d.apiKey.trim()?{apiKey:d.apiKey.trim()}:{}),
     ...(item.defaultScopes?{selectedScopes:d.selectedScopes}:{})
    })
   });
   setDrafts(prev=>({...prev,[item.id]:{...prev[item.id],clientSecret:'',apiKey:''}}));
   await load();
   setNotice(`Saved ${item.name} credentials.`);
  }catch(e){
   onError?.((e as Error).message);
  }finally{setBusy('');}
 };

 const authorizeProvider=async(item:any)=>{
  setBusy('auth:'+item.id);
  setNotice('');
  try{
   const res=await api('/oauth-credentials/'+encodeURIComponent(item.id)+'/authorize',{method:'POST'});
   if(res?.authorizationUrl){
    await openConnectorAuthorization(res.authorizationUrl);
    setNotice(`Finish authorizing ${item.name} in your browser.`);
   }else{
    await load();
    setNotice(`${item.name} connected.`);
   }
  }catch(e){
   onError?.((e as Error).message);
  }finally{setBusy('');}
 };

 const removeProvider=async(item:any)=>{
  setBusy('del:'+item.id);
  try{
   await api('/oauth-credentials/'+encodeURIComponent(item.id),{method:'DELETE'});
   setDrafts(prev=>({...prev,[item.id]:{clientId:'',clientSecret:'',apiKey:'',selectedScopes:(item.defaultScopes??[]).map((s:any)=>s.id)}}));
   await load();
   setNotice(`Cleared ${item.name} credentials.`);
  }catch(e){
   onError?.((e as Error).message);
  }finally{setBusy('');}
 };

 const toggleScope=(providerId:string,scopeId:string)=>{
  setDrafts(prev=>{
   const cur=prev[providerId]??{clientId:'',clientSecret:'',apiKey:'',selectedScopes:[]};
   const exists=cur.selectedScopes.includes(scopeId);
   const nextScopes=exists?cur.selectedScopes.filter(s=>s!==scopeId):[...cur.selectedScopes,scopeId];
   return {...prev,[providerId]:{...cur,selectedScopes:nextScopes}};
  });
 };

 const manualApps=items.filter(i=>i.requiresClientCredentials);
 const autoApps=items.filter(i=>!i.requiresClientCredentials);

 return <div className="oauth-credentials-page">
  <div className="oauth-header-row">
   <div>
    <h3>OAuth &amp; App Credentials</h3>
    <p className="form-note" style={{margin:'4px 0 0'}}>Register your own OAuth Client ID and Secret for apps that require account authorization (including Google Workspace and Google Cloud).</p>
   </div>
   <span className="oauth-tab-pill"><KeyRound size={12}/>OAuth</span>
  </div>

  {notice&&<p role="status" className="notice">{notice}</p>}

  <div className="oauth-redirect-box">
   <div>
    <strong>OAuth Redirect URI</strong>
    <small>Add this Authorized Redirect URI in Google Cloud Console or third-party OAuth app settings:</small>
   </div>
   <div className="oauth-copy-row">
    <code>{redirectUri}</code>
    <button type="button" className="secondary-button compact" onClick={copyRedirect}><Copy size={12}/>{copied?'Copied':'Copy'}</button>
   </div>
  </div>

  <h4 className="oauth-section-title">Apps Requiring OAuth Credentials ({manualApps.length})</h4>
  <div className="oauth-provider-list">
   {manualApps.map(item=>{
    const d=drafts[item.id]??{clientId:'',clientSecret:'',apiKey:'',selectedScopes:item.selectedScopes??[]};
    const isOpen=expanded===item.id;
    const isReady=Boolean(item.clientId&&(item.hasClientSecret||item.id!=='google')||item.hasApiKey);
    const statusText=item.authorized||item.connectedCount>0?'Authorized':isReady?'Credentials saved':'Setup required';
    return <div className={`oauth-provider-card ${isOpen?'open':''}`} key={item.id}>
     <button type="button" className="oauth-provider-summary" onClick={()=>setExpanded(isOpen?'':item.id)}>
      <span className="app-brand-icon"><img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(item.domain)}&sz=64`} alt="" width={18} height={18}/></span>
      <div className="oauth-provider-meta">
       <strong>{item.name}</strong>
       <small>{item.apps.join(' · ')}</small>
      </div>
      <span className={`oauth-status-pill ${item.authorized||item.connectedCount>0?'ok':isReady?'ready':''}`}>
       {(item.authorized||item.connectedCount>0)&&<CheckCircle2 size={11}/>}{statusText}
      </span>
     </button>

     {isOpen&&<div className="oauth-provider-body">
      <p className="form-note" style={{margin:'0 0 10px'}}>
       {item.notes}{' '}
       <a href={item.consoleUrl} target="_blank" rel="noreferrer">Open Developer Console <ExternalLink size={11}/></a>
      </p>

      {item.defaultScopes?.length>0&&<div className="oauth-scopes-box">
       <strong>Google APIs &amp; OAuth Scopes to authorize</strong>
       <div className="oauth-scopes-grid">
        {item.defaultScopes.map((s:any)=><label key={s.id} className="checkbox-label">
         <input type="checkbox" checked={d.selectedScopes.includes(s.id)} onChange={()=>toggleScope(item.id,s.id)}/>
         <span>{s.label}</span>
        </label>)}
       </div>
      </div>}

      <div className="form-columns" style={{gap:10}}>
       <label>
        Client ID
        <input value={d.clientId} placeholder={`Enter ${item.name} OAuth Client ID`} onChange={e=>setDrafts(prev=>({...prev,[item.id]:{...d,clientId:e.target.value}}))}/>
       </label>
       <label>
        Client Secret
        <input type="password" autoComplete="off" value={d.clientSecret} placeholder={item.hasClientSecret?'Saved — leave blank to keep':'Enter OAuth Client Secret'} onChange={e=>setDrafts(prev=>({...prev,[item.id]:{...d,clientSecret:e.target.value}}))}/>
       </label>
      </div>

      {item.id!=='google'&&<label>
       Personal Access Token / API Key (optional fallback)
       <input type="password" autoComplete="off" value={d.apiKey} placeholder={item.hasApiKey?'Saved — leave blank to keep':`Optional ${item.name} token`} onChange={e=>setDrafts(prev=>({...prev,[item.id]:{...d,apiKey:e.target.value}}))}/>
      </label>}

      <div className="button-group" style={{justifyContent:'flex-end',marginTop:6}}>
       {(item.clientId||item.hasClientSecret||item.hasApiKey||item.authorized)&&(
        <button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>removeProvider(item)}><Trash2 size={12}/>Clear</button>
       )}
       <button type="button" className="secondary-button compact" disabled={!!busy} onClick={()=>saveProvider(item)}>Save credentials</button>
       {(item.id==='google'?item.clientId&&item.hasClientSecret:isReady)&&(
        <button type="button" className="primary-button compact" disabled={!!busy} onClick={()=>authorizeProvider(item)}><ShieldCheck size={12}/>{item.authorized?'Re-authorize Google':'Authorize Account'}</button>
       )}
      </div>
     </div>}
    </div>;
   })}
  </div>

  <h4 className="oauth-section-title" style={{marginTop:18}}>Automatic / No-OAuth-ID Required ({autoApps.length} + Open MCPs)</h4>
  <p className="form-note" style={{margin:'4px 0 8px'}}>Public MCPs (Context7, Hugging Face, Exa, Firecrawl) skip OAuth completely, and these OAuth 2.1 apps negotiate credentials automatically — no Client ID needed here:</p>
  <div className="oauth-auto-grid">
   {autoApps.map(item=><div className="oauth-auto-chip" key={item.id}>
    <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(item.domain)}&sz=64`} alt="" width={14} height={14}/>
    <span>{item.name}</span>
   </div>)}
  </div>
 </div>;
}
