import {useState} from 'react';
import {ActivityGlyph,ToolIcon} from '../activity/ToolIcon';
import {api} from '../app/api';
import {toolActivityLabel} from './response-status';

export function ApprovalCard({approval,onResolved}:any){
 const [busy,setBusy]=useState<boolean|null>(null);
 const [error,setError]=useState('');
 const decide=async(approved:boolean)=>{
  setBusy(approved);
  setError('');
  try{
   await api('/runs/'+approval.runId+'/approvals/'+approval.id,{method:'POST',body:JSON.stringify({approved})});
   onResolved(approval.id);
  }catch(failure){setError((failure as Error).message);}
  finally{setBusy(null);}
 };
 return <section className="interaction-card interaction-approval" aria-label="Action approval">
  <header className="interaction-heading">
   <span className="interaction-icon"><ActivityGlyph kind="permission" size={19}/></span>
   <strong>Permission needed</strong>
  </header>
  <p className="interaction-action"><ToolIcon name={approval.name}/>{toolActivityLabel(approval.name)}</p>
  {approval.arguments&&Object.keys(approval.arguments).length>0&&<details className="interaction-details">
   <summary>View action details<ActivityGlyph kind="chevron" size={16}/></summary>
   <pre>{JSON.stringify(approval.arguments,null,2)}</pre>
  </details>}
  {error&&<p className="interaction-error" role="alert">{error}</p>}
  <footer className="interaction-actions">
   <button type="button" className="interaction-secondary" disabled={busy!==null} onClick={()=>void decide(false)}>{busy===false?'Denying…':'Deny'}</button>
   <button type="button" className="interaction-primary" disabled={busy!==null} onClick={()=>void decide(true)}>{busy===true?'Approving…':'Approve once'}</button>
  </footer>
 </section>;
}
