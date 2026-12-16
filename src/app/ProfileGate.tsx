import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {api} from './api';
import {HorizonLoading} from './RuntimeReady';
import {HorizonMark} from '../components/HorizonMark';
import {isDesktopEdition} from '../platform/edition';
import {ArrowRight,LockKeyhole,Pencil,Plus,Upload,X} from 'lucide-react';
import {ChoiceSelect} from '../settings/ChoiceSelect';
export function ProfileAvatar({profile,size=36}:{profile:any;size?:number}){return <span className="profile-letter-avatar" style={{width:size,height:size}}>{profile?.avatarImage?<img src={profile.avatarImage} alt=""/>:(String(profile?.name??'').trim().charAt(0)||'H').toUpperCase()}</span>;}
function ProfileFields({onSubmit,busy,error,submitText='Continue',profile}:any){
 const updating=!!profile;
 const [currentPassword,setCurrentPassword]=useState('');
 const [lockMinutes,setLockMinutes]=useState<number|null>(profile?.lockAfterMinutes??null);
 const [name,setName]=useState(profile?.name??''),[password,setPassword]=useState(''),[photo,setPhoto]=useState<string|undefined>(profile?.avatarImage),[photoError,setPhotoError]=useState('');const file=useRef<HTMLInputElement>(null);
 const upload=async(input:File)=>{setPhotoError('');try{if(!['image/png','image/jpeg','image/webp'].includes(input.type)||input.size>2*1024*1024)throw new Error('Choose a PNG, JPEG, or WebP image under 2 MiB.');const image=await createImageBitmap(input);try{if(image.width*image.height>16000000)throw new Error('Choose a smaller image.');const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const context=canvas.getContext('2d');if(!context)throw new Error('Could not prepare your photo.');const crop=Math.min(image.width,image.height);context.drawImage(image,(image.width-crop)/2,(image.height-crop)/2,crop,crop,0,0,128,128);setPhoto(canvas.toDataURL('image/png'));}finally{image.close();}}catch(error){setPhotoError((error as Error).message);}};
 return <form className="profile-form" onSubmit={(event:FormEvent)=>{event.preventDefault();void onSubmit(updating?{name,avatarImage:photo??null,lockAfterMinutes:lockMinutes,...(password?{currentPassword,newPassword:password}:{})}:{name,password,avatar:'letter',...(photo?{avatarImage:photo}:{})});}}>
  <div className="profile-photo-field"><button type="button" className="profile-photo-button" aria-label="Upload profile photo" onClick={()=>file.current?.click()}><ProfileAvatar profile={{name,avatarImage:photo}} size={64}/><span><Upload size={14}/>Add photo</span></button><input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event=>{const image=event.target.files?.[0];if(image)void upload(image);event.target.value='';}}/>{photo&&<button className="icon-button" type="button" aria-label="Remove photo" onClick={()=>setPhoto(undefined)}><X size={14}/></button>}</div>
  <label>Your name<input autoFocus maxLength={80} autoComplete="name" value={name} onChange={event=>setName(event.target.value)} placeholder="What should Horizon call you?" required/></label>
  <label>{updating?'New password':'Password'} <small>Optional</small><input type="password" minLength={8} maxLength={1024} autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)} placeholder="Optional · at least 8 characters if set"/></label>
  {updating&&password&&profile.passwordRequired!==false&&<label>Current password<input type="password" required maxLength={1024} autoComplete="current-password" value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></label>}
  {updating&&(profile.passwordRequired!==false||password.length>=8)&&<label>Lock after inactivity<ChoiceSelect aria-label="Lock after inactivity" value={lockMinutes??''} onChange={(event:any)=>setLockMinutes(event.target.value?Number(event.target.value):null)}><option value="">Never</option>{[1,5,10,15,30,60].map(minutes=><option key={minutes} value={minutes}>{minutes} minute{minutes===1?'':'s'}</option>)}</ChoiceSelect></label>}
  {(error||photoError)&&<p className="profile-error" role="alert">{photoError||error}</p>}
  <button className="primary-button profile-submit" disabled={busy}>{busy?'Saving…':submitText}</button>
 </form>;
}
async function restartIntoProfile(){if(!(window as any).__TAURI_INTERNALS__)throw new Error('Profile switching requires Horizon Desktop.');await invoke('profile_restart');}
export function ProfileGate({children}:{children:ReactNode}){
 const [state,setState]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[password,setPassword]=useState('');
 const refresh=()=>{setError('');return api('/profiles/status').then(value=>{setState(value);setSelected(value.activeProfile?.loginId??value.profiles?.[0]?.loginId??'');}).catch((error:Error)=>setError(error.message));};
 useEffect(()=>{if(isDesktopEdition)void refresh();},[]);
 useEffect(()=>{
  if(!isDesktopEdition)return;
  const changed=()=>void refresh();
  window.addEventListener('horizon:profile-changed',changed);
  return ()=>window.removeEventListener('horizon:profile-changed',changed);
 },[]);
 useEffect(()=>{
  if(!isDesktopEdition||!state?.authenticated||!state.profile?.lockAfterMinutes)return;
  const duration=Number(state.profile.lockAfterMinutes)*60000;
  let last=Date.now(),lastSent=last,pending=false,active=true;
  const touch=()=>{
   const time=Date.now();
   if(time-last>=duration){void refresh();return;}
   last=time;
   if(pending||time-lastSent<Math.min(10000,duration/4))return;
   pending=true;
   void api('/profiles/activity',{method:'POST'}).then(()=>{lastSent=time;}).catch(()=>{if(active)void refresh();}).finally(()=>{pending=false;});
  };
  const check=()=>{if(Date.now()-lastSent>=duration)void refresh();};
  for(const event of ['pointerdown','keydown','wheel','touchstart'])window.addEventListener(event,touch,{capture:true,passive:true});
  const timer=setInterval(check,Math.min(5000,duration/4));
  return ()=>{
   active=false;clearInterval(timer);
   for(const event of ['pointerdown','keydown','wheel','touchstart'])window.removeEventListener(event,touch,true);
  };
 },[state?.authenticated,state?.profile?.id,state?.profile?.lockAfterMinutes]);
 if(!isDesktopEdition)return <>{children}</>;
 if(!state)return <HorizonLoading title="Opening your workspace">{error&&<><p className="profile-error" role="alert">Could not open your profile. {error}</p><button type="button" className="primary-button" onClick={()=>void refresh()}>Retry</button></>}</HorizonLoading>;
 if(state.authenticated)return <>{children}</>;
 const initialized=!!state.initialized||state.profiles?.length>0;
 const create=async(input:any)=>{setBusy(true);setError('');try{const result=await api('/profiles/create',{method:'POST',body:JSON.stringify(input)});if(result.authenticated)await refresh();else{await refresh();}}catch(error){setError((error as Error).message);}finally{setBusy(false);}};
 const unlock=async(event:FormEvent)=>{event.preventDefault();setBusy(true);setError('');try{const result=await api('/profiles/login',{method:'POST',body:JSON.stringify({loginId:selected,password})});if(result.selectRequired){const selection=await api('/profiles/select',{method:'POST',body:JSON.stringify({loginId:selected,password})});if(!selection.selected)throw new Error('That password is incorrect.');setPassword('');if(selection.restartRequired)await restartIntoProfile();await refresh();return;}if(!result.authenticated)throw new Error('That password is incorrect.');setPassword('');await refresh();}catch(error){setError((error as Error).message);}finally{setBusy(false);}};
 return <main className="profile-gate"><section className="profile-card" aria-labelledby="profile-title"><div className="onboarding-centered-brand"><HorizonMark size={43}/><span>Horizon</span></div><h1 id="profile-title" className="onboarding-centered-title">{initialized?'Welcome back.':'Make yourself at home.'}</h1>
 {!initialized?<ProfileFields onSubmit={create} busy={busy} error={error}/>:<form className="profile-form" onSubmit={unlock}><label>Profile<ChoiceSelect aria-label="Profile" value={selected} onChange={(event:any)=>setSelected(event.target.value)}>{state.profiles.map((profile:any)=><option key={profile.id} value={profile.loginId}>{profile.name}</option>)}</ChoiceSelect></label>{state.profiles.find((profile:any)=>profile.loginId===selected)?.passwordRequired!==false&&<label>Password<input autoFocus type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required/></label>}{error&&<p className="profile-error" role="alert">{error}</p>}<button className="primary-button profile-submit" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form>}
 </section></main>;
}
export function ProfileManager({onClose,onError}:any){
 const [state,setState]=useState<any>(null),[createOpen,setCreateOpen]=useState(false),[editOpen,setEditOpen]=useState(false),[lockOpen,setLockOpen]=useState(false),[busy,setBusy]=useState(false),[passwords,setPasswords]=useState<Record<string,string>>({}),[error,setError]=useState('');
 const refresh=()=>api('/profiles/status').then(setState).catch((error:Error)=>setError(error.message));useEffect(()=>{void refresh();},[]);
 const create=async(input:any)=>{setBusy(true);setError('');try{const created=await api('/profiles/create',{method:'POST',body:JSON.stringify(input)});const selected=await api('/profiles/select',{method:'POST',body:JSON.stringify({loginId:created.profile.loginId,password:input.password})});if(!selected.selected)throw new Error('The new profile was created, but could not be opened.');setCreateOpen(false);if(selected.restartRequired)await restartIntoProfile();else{onClose();location.reload();}}catch(error){setError((error as Error).message);}finally{setBusy(false);}};
 const update=async(input:any)=>{
  setBusy(true);setError('');
  try{
   const {profile}=await api('/profiles/current',{method:'PATCH',body:JSON.stringify(input)});
   setState((previous:any)=>({...previous,profile,activeProfile:profile,profiles:previous.profiles.map((item:any)=>item.id===profile.id?profile:item)}));
   setEditOpen(false);
   window.dispatchEvent(new Event('horizon:profile-changed'));
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 const lock=async()=>{
  setBusy(true);setError('');
  try{
   await api('/profiles/session',{method:'DELETE'});
   window.dispatchEvent(new Event('horizon:profile-changed'));
   onClose();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 };
 const select=async(profile:any)=>{setBusy(true);setError('');try{const result=await api('/profiles/select',{method:'POST',body:JSON.stringify({loginId:profile.loginId,password:passwords[profile.id]??''})});if(!result.selected)throw new Error('That password is incorrect.');if(result.restartRequired)await restartIntoProfile();else{onClose();location.reload();}}catch(error){setError((error as Error).message);setBusy(false);}};
 return <div className="modal-backdrop profile-manager-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section className="dialog profile-manager" role="dialog" aria-modal="true" aria-labelledby="profiles-heading"><header><h2 id="profiles-heading">Manage profiles</h2><button className="icon-button" aria-label="Close profiles" onClick={onClose}><X size={18}/></button></header>{error&&<p className="profile-error" role="alert">{error}</p>}{state?.profiles?.map((profile:any)=>{const active=profile.id===state.activeProfile?.id;return <div className="profile-row" key={profile.id}><ProfileAvatar profile={profile}/><div><strong>{profile.name}</strong>{active&&<small>Current profile</small>}</div>{active&&state.authenticated&&<div className="profile-switch"><button type="button" className="secondary-button compact" onClick={()=>{setCreateOpen(false);setLockOpen(false);setError('');setEditOpen(!editOpen);}}><Pencil size={14}/>Edit</button>{profile.passwordRequired&&<button type="button" className="secondary-button compact" onClick={()=>{setEditOpen(false);setCreateOpen(false);setLockOpen(!lockOpen);}}><LockKeyhole size={14}/>Lock profile</button>}</div>}{!active&&<div className="profile-switch">{profile.passwordRequired!==false&&<input aria-label={'Password for '+profile.name} type="password" autoComplete="current-password" value={passwords[profile.id]??''} onChange={event=>setPasswords(previous=>({...previous,[profile.id]:event.target.value}))} placeholder="Password"/>}<button className="secondary-button compact" disabled={busy||profile.passwordRequired!==false&&!passwords[profile.id]?.length} onClick={()=>void select(profile)}>Switch</button></div>}</div>;})}{editOpen&&state?.profile&&<ProfileFields key={state.profile.id} profile={state.profile} onSubmit={update} busy={busy} error="" submitText="Save profile"/>}
 {lockOpen&&<div className="profile-form"><p>Lock this profile now? Already authorized background work continues.</p><div className="button-group"><button type="button" className="secondary-button" onClick={()=>setLockOpen(false)}>Cancel</button><button type="button" className="primary-button" disabled={busy} onClick={()=>void lock()}>Lock profile</button></div></div>}
 {!editOpen&&!lockOpen&&(createOpen?<ProfileFields onSubmit={create} busy={busy} error={error}/>:<button className="profile-add secondary-button" onClick={()=>setCreateOpen(true)}><Plus size={16}/>Add profile</button>)}</section></div>;
}
