import {useEffect,useState} from 'react';
import {api} from '../app/api';

function buildTiers(weightBudgetGiB:number){
 return [
  {id:'performance',label:'Best performance',maxWeightGiB:Math.min(weightBudgetGiB,Math.max(.25,weightBudgetGiB*.35)),description:'Smaller models for quicker replies.'},
  {id:'overall',label:'Best overall',maxWeightGiB:weightBudgetGiB*.65,description:'A balance of model size and headroom.'},
  {id:'quality',label:'Best quality',maxWeightGiB:weightBudgetGiB,description:'Larger models within the estimated budget.'},
 ];
}

function pickTierModels(tiers:any[],catalog:any[]){
 const used=new Set<string>();
 const result:Record<string,any>={};
 for(const tier of tiers){
  const fitting=catalog
   .filter((m:any)=>m.estimatedWeightGiB!=null&&m.estimatedWeightGiB<=tier.maxWeightGiB)
   .sort((a:any,b:any)=>{
    if(tier.id==='quality')return b.estimatedWeightGiB-a.estimatedWeightGiB;
    return Math.abs(a.estimatedWeightGiB-tier.maxWeightGiB*.8)-Math.abs(b.estimatedWeightGiB-tier.maxWeightGiB*.8);
   });
  const chosen=fitting.find((m:any)=>!used.has(m.id))??fitting[0]??null;
  if(chosen)used.add(chosen.id);
  result[tier.id]=chosen;
 }
 return result;
}

export function ModelRecommendations({onSelect,selected,onboarding=false,confirmed=true,onConfirmedChange,onBudgetChange,editing=false,onEditingChange,retryKey=0}:any){
 const [hardware,setHardware]=useState<any>(null),[catalog,setCatalog]=useState<any[]>([]),[loadingCatalog,setLoadingCatalog]=useState(false),[error,setError]=useState(''),[customBudget,setCustomBudget]=useState(''),[overrideBudget,setOverrideBudget]=useState<number|null>(null);
 useEffect(()=>{
  let active=true;
  setHardware(null);
  setError('');
  api('/model-library/hardware').then(value=>{
   if(!active)return;
   setHardware(value);
   const initial=overrideBudget??value.weightBudgetGiB;
   setCustomBudget(initial.toFixed(1));
   onBudgetChange?.(initial);
  }).catch(error=>{if(active)setError(error.message);});
  return()=>{active=false;};
 },[retryKey]);

 useEffect(()=>{
  if(!hardware||!confirmed)return;
  let active=true;
  setLoadingCatalog(true);
  api('/model-library/catalog?q=&format=gguf&kind=chat').then(data=>{
   if(active)setCatalog(data.models??[]);
  }).catch(()=>{}).finally(()=>{if(active)setLoadingCatalog(false);});
  return()=>{active=false;};
 },[hardware,confirmed]);

 if(!hardware)return <section className="model-recommendations" aria-label="Models for your device"><p role="status">{error||'Checking your device…'}</p></section>;

 const activeBudget=overrideBudget??hardware.weightBudgetGiB;
 const tiers=overrideBudget!=null?buildTiers(overrideBudget):hardware.tiers;
 const tierModels=pickTierModels(tiers,catalog);
 const gpuText=hardware.gpus?.length
  ? hardware.gpus.map((gpu:any)=>`${gpu.name} · ${gpu.totalGiB.toFixed(1)} GB VRAM (${gpu.freeGiB.toFixed(1)} GB free)`).join(', ')
  : hardware.unified
   ? 'Apple Silicon · Unified memory'
   : 'No dedicated PCI/GPU detected (CPU mode)';

 if(onboarding&&!confirmed){
  return <section className="model-recommendations" aria-label="System configuration">
   <div className="system-config-card">
    <div className="system-config-grid">
     <div><span>Operating system</span><strong>{hardware.platform} ({hardware.arch})</strong></div>
     <div><span>Processor (CPU)</span><strong>{hardware.cpu}</strong></div>
     <div><span>System memory (RAM)</span><strong>{hardware.ramGiB.toFixed(1)} GB total · {hardware.availableRamGiB.toFixed(1)} GB available</strong></div>
     <div><span>GPU / PCI accelerator</span><strong>{gpuText}</strong></div>
     <div><span>Estimated model budget</span><strong>{activeBudget.toFixed(1)} GiB</strong></div>
    </div>
    {editing&&(
     <form className="system-config-edit" onSubmit={event=>{
      event.preventDefault();
      const parsed=Number(customBudget);
      const next=Number.isFinite(parsed)&&parsed>=0.25?parsed:activeBudget;
      setOverrideBudget(next);
      onBudgetChange?.(next);
      onEditingChange?.(false);
      onConfirmedChange?.(true);
     }}>
      <label>Available memory budget for models (GiB)
       <input type="number" min="0.5" max="1024" step="0.5" value={customBudget} onChange={event=>setCustomBudget(event.target.value)}/>
      </label>
      <div className="button-group">
       <button type="button" className="secondary-button" onClick={()=>onEditingChange?.(false)}>Cancel</button>
       <button type="submit" className="primary-button">Apply &amp; continue</button>
      </div>
     </form>
    )}
   </div>
  </section>;
 }

 return <section className="model-recommendations" aria-label="Models for your device">
  {!onboarding&&<><strong>Find Your Fit</strong><p>Choose what matters most. Suggestions use available device memory; speed and quality depend on the model and are not benchmark guarantees.</p><div className="model-device-info">{hardware.gpus.length?hardware.gpus.map((gpu:any)=>gpu.name+' · '+gpu.freeGiB.toFixed(1)+' GB available').join(', '):hardware.unified?'Apple Silicon · unified memory':hardware.cpu} · {hardware.ramGiB.toFixed(0)} GB RAM</div></>}
  <div className="model-recommendation-choices">{tiers.map((tier:any)=>{
   const match=tierModels[tier.id];
   return <button type="button" key={tier.id} aria-pressed={selected===tier.id} onClick={()=>onSelect(onboarding?{tier,model:match}:tier)}>
    <span className="tier-kicker">{tier.label}</span>
    {match?<>
     <div className="tier-model-row"><strong>{match.name}</strong><span className="tier-size">~{match.estimatedWeightGiB.toFixed(1)} GB</span></div>
     <small>{tier.description}</small>
    </>:<>
     <strong>{loadingCatalog?'Finding best model…':'No exact match'}</strong>
     <small>{tier.description}</small>
     <small>Up to {tier.maxWeightGiB.toFixed(1)} GiB of estimated weights</small>
    </>}
   </button>;
  })}</div>
 </section>;
}
