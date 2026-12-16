import type {AppContext} from '../app.ts';
import type {ToolContext} from '../tools/registry.ts';
export function readResearch(app:AppContext,id:string){return app.store.get('research',id)??app.ephemeral.get('private-research:'+id);}
export function saveResearch(record:any,ctx:ToolContext){record.failures=record.candidates.filter((item:any)=>item.status==='failed').length;record.excluded=record.candidates.filter((item:any)=>item.status==='excluded').length;record.failureReasons=Object.entries(record.candidates.filter((item:any)=>['failed','excluded'].includes(item.status)).reduce((counts:any,item:any)=>{const reason=item.error??'Unknown failure';counts[reason]=(counts[reason]??0)+1;return counts;},{})).map(([reason,count])=>({reason,count}));record.updatedAt=new Date().toISOString();if(ctx.incognito)ctx.app.ephemeral.set('private-research:'+record.id,record);else ctx.app.store.put('research',record);return record;}
export function researchSnapshot(record:any){const {candidates,seenUrls,notes,report,...rest}=record;return {...rest,failures:record.candidates.filter((item:any)=>item.status==='failed').length,excluded:record.candidates.filter((item:any)=>item.status==='excluded').length,failureReasons:Object.entries(record.candidates.filter((item:any)=>['failed','excluded'].includes(item.status)).reduce((counts:any,item:any)=>{const reason=item.error??'Unknown failure';counts[reason]=(counts[reason]??0)+1;return counts;},{})).map(([reason,count])=>({reason,count})),sources:record.sources.map(({text,...source}:any)=>source),pendingCandidates:record.candidates.filter((item:any)=>item.status==='pending').length};}
export function recoverResearch(app:AppContext){for(const record of app.store.list('research').filter(item=>item.status==='running'))app.store.put('research',{...record,status:'interrupted',stage:'interrupted',reason:'The server restarted. Resume to continue from confirmed evidence.'});}
function evidenceURL(value:string){
 let url:URL;
 try{url=new URL(value);}catch{return undefined;}
 if(!['http:','https:'].includes(url.protocol))return undefined;
 url.username='';
 url.password='';
 for(const key of [...url.searchParams.keys()])if(/token|secret|password|auth|api[_-]?key|signature|credential/i.test(key))url.searchParams.delete(key);
 return url.href;
}
export function researchEvidence(record:any,withNotes=false){
 return {version:1,topic:record.topic,strategy:record.strategy,status:record.status,limitations:record.reason?[record.reason]:[],
  totals:{domains:record.domains,pages:record.pages,failures:record.failures,excluded:record.excluded},
  sources:record.sources.map((source:any)=>({id:source.id,title:source.title,url:evidenceURL(source.url),domain:source.domain,retrievedAt:source.retrievedAt,digest:source.digest,
   ...(withNotes&&source.note?{note:source.note}:{})}))};
}
export function sourceInventory(record:any,withNotes=true){return `# Research source inventory\n\nQuestion: ${record.topic}\nMode: ${record.strategy}\nStatus: ${record.status}\nWebsites successfully read: ${record.domains}${record.strategy==='deep_search'?' / '+record.target:''}\nPages read: ${record.pages}\nFailed/excluded pages: ${record.failures}\n${record.reason?'\nLimitation: '+record.reason+'\n':''}\n`+record.sources.map((source:any)=>`## ${source.id}: ${source.title}\n\nURL: ${evidenceURL(source.url)??'Unavailable'}\nWebsite: ${source.domain}\nRetrieved: ${source.retrievedAt}\nContent digest: ${source.digest}\nQuery: ${source.query}\n\n${withNotes?(source.note||'Read successfully; analysis pending.'):''}\n`).join('\n');}
