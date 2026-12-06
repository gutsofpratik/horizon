import {Search,BookOpen} from 'lucide-react';
export function ModelOptions({settings,onSettings,running,onClose}:any){
 const isDeepSearch=settings.researchStrategy==='deep_search';
 const isDeepResearch=settings.researchStrategy==='deep_research';
 return <>
  <button type="button" role="menuitemradio" aria-checked={isDeepSearch} disabled={running} onClick={()=>{onSettings({...settings,researchStrategy:isDeepSearch?'standard':'deep_search',webSearchEnabled:true,researchTarget:100});onClose?.();}}>
   <Search size={16}/><span className="composer-menu-item-text"><strong>Deep Search</strong><small>Search broadly across multiple web sources</small></span>{isDeepSearch&&<span className="mode-selected-dot"/>}
  </button>
  <button type="button" role="menuitemradio" aria-checked={isDeepResearch} disabled={running} onClick={()=>{onSettings({...settings,researchStrategy:isDeepResearch?'standard':'deep_research',webSearchEnabled:true});onClose?.();}}>
   <BookOpen size={16}/><span className="composer-menu-item-text"><strong>Deep Research</strong><small>In-depth multi-step research with citations</small></span>{isDeepResearch&&<span className="mode-selected-dot"/>}
  </button>
 </>;
}
