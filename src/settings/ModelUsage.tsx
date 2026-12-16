import {useEffect,useState} from 'react';
import {Download} from 'lucide-react';
import {api,downloadText} from '../app/api';
import {ChoiceSelect} from './ChoiceSelect';

const fields=['inputTokens','cachedTokens','generatedTokens'] as const;
type Field=typeof fields[number];
type Metric={total:number;reported:number};
type Row={day:string;provider:string;providerId:string;model:string;location:string;rounds:number}&Record<Field,Metric>;
const category=(location:string)=>location==='local'?'Local':location==='cloud'?'Cloud / remote':'Unknown';
const initial=(days:number)=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);
function cells(metric:Metric,rounds:number){
 return metric.reported===0?'Unknown':metric.total.toLocaleString()+(metric.reported<rounds?' (partial)':'');
}
const csvCell=(value:unknown)=>{
 let text=String(value??'');
 if(/^[=+@\-\x09\r\n]/.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
};

export function ModelUsage(){
 const [from,setFrom]=useState(()=>initial(29)),[through,setThrough]=useState(()=>initial(0)),[location,setLocation]=useState('all');
 const [rows,setRows]=useState<Row[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;
  setError('');setLoading(true);
  if(!from||!through){setRows([]);setLoading(false);return;}
  api<{rows:Row[]}>('/model-usage?'+new URLSearchParams({from,through})).then(value=>{if(active)setRows(value.rows);}).catch(error=>{if(active){setRows([]);setError(error.message);}})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[from,through]);
 const visible=rows.filter(row=>location==='all'||row.location===location);
 const exportCsv=()=>{
  const header=['Date (UTC)','Provider','Model','Location','Recorded rounds','Input tokens','Input rounds reported','Cached tokens','Cache rounds reported','Generated tokens','Output rounds reported'];
  const lines=visible.map(row=>[row.day,row.provider,row.model,category(row.location),row.rounds,...fields.flatMap(field=>[row[field].reported?row[field].total:'',row[field].reported])]);
  downloadText('horizon-model-usage.csv',[header,...lines].map(line=>line.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
 };
 const summary=['local','cloud','unknown'].map(location=>{
  const selected=visible.filter(row=>row.location===location);
  const rounds=selected.reduce((sum,row)=>sum+row.rounds,0);
  const totals=fields.map(field=>selected.reduce((total,row)=>({total:total.total+row[field].total,reported:total.reported+row[field].reported}),{total:0,reported:0}));
  return {location,rounds,totals};
 }).filter(row=>row.rounds>0);
 return <section aria-label="Model usage">
  <div className="settings-page-heading"><h3>Model usage</h3><button className="secondary-button compact" disabled={!visible.length||loading} onClick={exportCsv}><Download size={14}/>Export CSV</button></div>
  <div className="conversation-search-filters"><label>From (UTC)<input type="date" value={from} max={through||undefined} onChange={event=>setFrom(event.target.value)}/></label><label>Through (UTC)<input type="date" value={through} min={from||undefined} onChange={event=>setThrough(event.target.value)}/></label><label>Location<ChoiceSelect aria-label="Usage location" value={location} onChange={(event:any)=>setLocation(event.target.value)}><option value="all">All workloads</option><option value="local">Local</option><option value="cloud">Cloud / remote</option><option value="unknown">Unknown</option></ChoiceSelect></label></div>
  <p className="form-note">Totals count reported tokens from saved chat runs. A partial total includes only rounds that reported that metric.</p>
  {error&&<p className="message-error" role="alert">{error}</p>}
  {!loading&&!error&&!visible.length&&<p className="form-note">No usage recorded for this period and location.</p>}
  {summary.map(row=><p key={row.location}><strong>{category(row.location)}</strong> · {cells(row.totals[0],row.rounds)} input · {cells(row.totals[1],row.rounds)} cached · {cells(row.totals[2],row.rounds)} generated</p>)}
  {!!visible.length&&<div className="table-scroll" aria-busy={loading}><table className="model-usage-table"><thead><tr>{['Date','Provider','Model','Location','Input','Cached','Generated'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{visible.map(row=><tr key={JSON.stringify([row.day,row.providerId,row.model,row.location])}><td>{row.day}</td><td>{row.provider}</td><td>{row.model}</td><td>{category(row.location)}</td>{fields.map(field=><td key={field}>{cells(row[field],row.rounds)}</td>)}</tr>)}</tbody></table></div>}
 </section>;
}
