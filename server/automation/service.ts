import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {AppContext} from '../app.ts';
import {nextOccurrence,sameCalendar} from './calendar.ts';
import type {ToolRegistry} from '../tools/registry.ts';
export const automationCalendar=z.discriminatedUnion('kind',[z.object({kind:z.literal('once'),at:z.string().datetime({offset:true})}).strict(),z.object({kind:z.literal('interval'),seconds:z.number().int().min(60).max(31536000)}).strict(),z.object({kind:z.literal('cron'),expression:z.string().max(150),timeZone:z.string().max(100)}).strict()]);
export const automationInput=z.object({name:z.string().trim().min(1).max(150),prompt:z.string().trim().min(1).max(100000),calendar:automationCalendar,conversationMode:z.enum(['continue','fresh']).default('fresh'),conversationId:z.string().optional(),projectId:z.string().optional(),assistantId:z.string().optional(),providerId:z.string().min(1),model:z.string().min(1),backendId:z.string().default('builtin'),approvalMode:z.enum(['ask','auto','full']).default('ask'),toolNames:z.array(z.string()).max(300).default([]),misfire:z.enum(['skip','coalesce','catch_up']).default('coalesce'),retryLimit:z.number().int().min(0).max(5).default(0),enabled:z.boolean().default(true)}).strict();
type AutomationConfiguration=z.infer<typeof automationInput>;

export class Automations {
 private timer?:ReturnType<typeof setInterval>;private busy=false;private closed=false;
 constructor(private app:AppContext){for(const row of app.store.list('automation_occurrences').filter(r=>['dispatching','running'].includes(r.status)))app.store.put('automation_occurrences',{...row,status:'interrupted',error:'Host restarted. Inspect the saved conversation before retrying; no work was replayed.'});}
 async preview(body:unknown){
  const calendar=automationCalendar.parse(body);
  const occurrences:string[]=[];
  for(let cursor=Date.now();occurrences.length<3;){
   const at=await nextOccurrence(calendar,cursor);
   if(!at)break;
   occurrences.push(at);
   cursor=Date.parse(at);
  }
  return {occurrences,timeZone:calendar.kind==='cron'?calendar.timeZone:undefined};
 }
 list(){return this.app.store.list('automation_jobs');}
 get(id:string){const item=this.app.store.get('automation_jobs',id);if(!item)throw new Error('Automation not found');return item;}
 private configuration(input:AutomationConfiguration,inspectTools=false){
  const store=this.app.store;
  const errors:string[]=[],warnings:string[]=[];
  if(input.backendId&&input.backendId!=='builtin')errors.push('Choose the built-in assistant. Scheduled external agents require an unattended permission adapter.');
  const provider=store.get('providers',input.providerId);
  if(!provider)errors.push('Provider not found');
  const local=input.providerId==='builtin'?store.get('local_models',input.model):undefined;
  if(input.providerId==='builtin'&&(!local||local.task==='speech'))errors.push('Choose an installed chat model.');
  if(provider&&provider.id!=='builtin')warnings.push('Provider connectivity and model availability are checked when the task runs.');
  const chat=input.conversationMode==='continue'?store.get('conversations',input.conversationId??''):undefined;
  if(input.conversationMode==='continue'&&(!chat||chat.incognito))errors.push('Select a saved conversation');
  if(chat&&input.projectId&&input.projectId!==chat.projectId)errors.push('The selected conversation belongs to a different project.');
  const projectId=chat?.projectId??input.projectId;
  const project=projectId?store.get('projects',projectId):undefined;
  if(projectId&&!project)errors.push('Project not found');
  const tools=inspectTools?this.app.ephemeral.get('tools') as ToolRegistry|undefined:undefined;
  const settings=store.get('settings','main');
  if(inspectTools&&input.toolNames?.length&&settings?.toolsEnabled===false)warnings.push('Tools are disabled in Settings.');
  if(tools)for(const name of new Set(input.toolNames??[])){
   const tool=tools.tools.get(name);
   if(!tool){warnings.push(name+' is not registered.');continue;}
   const unavailable=tool.available?.();
   if(unavailable)warnings.push(name+' — '+unavailable);
  }
  return {errors,warnings,model:local?.name??input.model,provider:provider?.name??input.providerId,conversation:chat?.incognito?undefined:chat?.title,project:project?.name};
 }
 async validate(body:unknown){
  const input=automationInput.parse(body);
  const result=this.configuration(input,true);
  let nextRunAt:string|null=null;
  try{
   nextRunAt=await nextOccurrence(input.calendar,Date.now());
   if(!nextRunAt&&input.enabled)result.errors.push('Choose a future occurrence');
  }catch(error){result.errors.push((error as Error).message);}
  return {...result,nextRunAt,valid:result.errors.length===0};
 }
 async save(body:unknown,id=randomUUID()){
  const input=automationInput.parse(body),before=this.app.store.get('automation_jobs',id);
  if(before?.archivedAt)throw new Error('Restore this automation before editing it');
  const fault=this.configuration(input).errors[0];if(fault)throw new Error(fault);
  const recalculated=before&&sameCalendar(before.calendar,input.calendar)?undefined:await nextOccurrence(input.calendar,Date.now());
  const previous=this.app.store.get('automation_jobs',id);
  if(previous?.archivedAt)throw new Error('Restore this automation before editing it');
  if(!previous&&this.list().filter(job=>!job.archivedAt).length>=100)throw new Error('Maximum of 100 automation jobs reached');
  if(before&&!previous)throw new Error('This automation was removed while editing. Refresh and try again.');
  if(previous&&(!before||!sameCalendar(previous.calendar,before.calendar))){
   throw new Error('The schedule changed while editing. Refresh before saving.');
  }
  const preserve=previous&&sameCalendar(previous.calendar,input.calendar);
  const nextRunAt=preserve?previous.nextRunAt:recalculated;
  if(!nextRunAt&&input.enabled)throw new Error('Choose a future occurrence');
  return this.app.store.put('automation_jobs',{...previous,...input,id,nextRunAt,
   catchUpRemaining:preserve&&previous.misfire===input.misfire?previous.catchUpRemaining:undefined,
   createdAt:previous?.createdAt??new Date().toISOString(),authorizedBy:'user',pausedByUser:!input.enabled});
 }
 toggle(id:string,enabled:boolean){const item=this.get(id);if(item.archivedAt)throw new Error('Restore this automation before enabling it');if(enabled&&!item.nextRunAt)throw new Error('Reschedule this completed job before enabling it');return this.app.store.put('automation_jobs',{...item,enabled,pausedByUser:!enabled});}
 archive(id:string,archived:boolean){
  const job=this.get(id);
  if(archived===!!job.archivedAt)return job;
  if(!archived&&this.list().filter(item=>!item.archivedAt).length>=100)throw new Error('Maximum of 100 automation jobs reached');
  return this.app.store.put('automation_jobs',{...job,enabled:false,pausedByUser:true,archivedAt:archived?new Date().toISOString():undefined});
 }
 history(id?:string){return this.app.store.list('automation_occurrences').filter(r=>!id||r.jobId===id).slice(0,200);}
 private activeCount(){return this.app.store.list('automation_occurrences').filter(r=>['dispatching','queued','running'].includes(r.status)).length;}
 cancel(id:string){const occurrence=this.app.store.get('automation_occurrences',id);if(!occurrence)throw new Error('Occurrence not found');if(occurrence.runId)this.app.ephemeral.get('agent')?.cancel(occurrence.runId);if(occurrence.queueId){const job=this.app.store.get('message_queue',occurrence.queueId);if(job?.status==='running')this.app.ephemeral.get('agent')?.cancel(job.runId);else if(['queued','paused'].includes(job?.status))this.app.ephemeral.get('messageQueue')?.cancel(occurrence.conversationId,occurrence.queueId);}return this.app.store.put('automation_occurrences',{...occurrence,status:'cancelled',finishedAt:new Date().toISOString()});}
 async dispatch(job:any,at:string,manual=false){if(this.get(job.id).archivedAt)throw new Error('Restore this automation before running it');if(this.closed)throw new Error('Automation worker is closing');const id=manual?job.id+':manual:'+randomUUID():job.id+':'+at;const old=this.app.store.get('automation_occurrences',id);if(old)return old;if(this.activeCount()>=6)throw new Error('Six automation occurrences are already active; wait or cancel an existing task');
  let conversationId=job.conversationMode==='continue'?job.conversationId:randomUUID();if(job.conversationMode==='fresh')this.app.store.put('conversations',{id:conversationId,title:job.name,messages:[],projectId:job.projectId,assistantId:job.assistantId,providerId:job.providerId,model:job.model,automationId:job.id,createdAt:new Date().toISOString()});
  const record=this.app.store.put('automation_occurrences',{id,jobId:job.id,conversationId,scheduledAt:at,status:'dispatching',attempt:1,createdAt:new Date().toISOString()});
  try{const fault=this.configuration(job).errors[0];if(fault)throw new Error(fault);const queue=this.app.ephemeral.get('messageQueue'),existing=this.app.store.list('message_queue').find(r=>r.input?.automationOccurrence===id);const queued=existing?{queueId:existing.id}:queue.enqueue({content:job.prompt,conversationId,providerId:job.providerId,model:job.model,approvalMode:job.approvalMode,enabledToolNames:job.toolNames,edition:process.env.OPENCLAUDE_DESKTOP_OWNED==='1'?'desktop':'web',automationOccurrence:id,taskMode:'chat'});return this.app.store.put('automation_occurrences',{...record,status:'queued',queueId:queued.queueId});}catch(error){return this.app.store.put('automation_occurrences',{...record,status:'failed_before_dispatch',error:(error as Error).message});}
 }
 async tick(){if(this.busy||this.closed)return;this.busy=true;try{
  for(const item of this.app.store.list('automation_occurrences').filter(r=>['queued','paused','running','interrupted'].includes(r.status)&&r.queueId)){
   const queued=this.app.store.get('message_queue',item.queueId);
   if(queued?.status==='queued')void this.app.ephemeral.get('messageQueue')?.drain(item.conversationId);
   if(queued&&(item.status!==queued.status||item.runId!==queued.runId||item.finishedAt!==queued.finishedAt||item.error!==queued.error)){
    this.app.store.put('automation_occurrences',{...item,runId:queued.runId,status:queued.status,finishedAt:queued.finishedAt,error:queued.error});
   }
  }
  for(const item of this.history().filter(r=>r.status==='failed_before_dispatch')){const job=this.get(item.jobId);if(this.activeCount()>=6)break;if(job.pausedByUser||(item.attempt??1)>job.retryLimit||Date.now()-Date.parse(item.updatedAt)<30000)continue;const queueId=this.app.store.list('message_queue').find(r=>r.input?.automationOccurrence===item.id)?.id;if(queueId){this.app.store.put('automation_occurrences',{...item,status:'queued',queueId});continue;}try{const fault=this.configuration(job as unknown as AutomationConfiguration).errors[0];if(fault)throw new Error(fault);const queued=this.app.ephemeral.get('messageQueue').enqueue({content:job.prompt,conversationId:item.conversationId,providerId:job.providerId,model:job.model,approvalMode:job.approvalMode,enabledToolNames:job.toolNames,edition:process.env.OPENCLAUDE_DESKTOP_OWNED==='1'?'desktop':'web',automationOccurrence:item.id,taskMode:'chat'});this.app.store.put('automation_occurrences',{...item,status:'queued',queueId:queued.queueId,attempt:(item.attempt??1)+1});}catch(error){this.app.store.put('automation_occurrences',{...item,attempt:(item.attempt??1)+1,error:(error as Error).message});}}
  const now=Date.now();
  for(const job of this.list().filter(j=>j.enabled&&j.nextRunAt&&Date.parse(j.nextRunAt)<=now))await this.advance(job.id,now);

 }finally{this.busy=false;}}
 private async advance(id:string,now:number){
  for(let step=0;step<3;step++){
   const job=this.app.store.get('automation_jobs',id);
   if(!job?.enabled||!job.nextRunAt||Date.parse(job.nextRunAt)>now)return;
   const at=job.nextRunAt,due=Date.parse(at);
   const currentSchedule=()=>{
    const current=this.app.store.get('automation_jobs',id);
    return current&&!current.archivedAt&&current.nextRunAt===at&&current.misfire===job.misfire&&sameCalendar(current.calendar,job.calendar)?current:undefined;
   };
   const catchUp=job.misfire==='catch_up';
   const remaining=(job.catchUpRemaining??3)-1;
   try{
    if(job.misfire!=='skip'||now-due<60000){
     if(this.activeCount()>=6)return;
     await this.dispatch(job,at);
    }
    // Keep interval runs aligned to their original cadence after a missed window.
    const interval=job.calendar.kind==='interval'?job.calendar.seconds*1000:0;
    const latest=interval?due+Math.floor((now-due)/interval)*interval:now;
    const next=await nextOccurrence(job.calendar,catchUp&&remaining>0?due:latest);
    const current=currentSchedule();
    if(!current)return;
    const more=catchUp&&remaining>0&&next!==null&&Date.parse(next)<=now;
    this.app.store.put('automation_jobs',{...current,nextRunAt:next,enabled:current.enabled&&!!next,
     catchUpRemaining:more?remaining:undefined,lastTickAt:new Date().toISOString(),lastError:undefined});
    if(!more||!current.enabled)return;
   }catch(error){
    const current=currentSchedule();
    if(current)this.app.store.put('automation_jobs',{...current,lastTickAt:new Date().toISOString(),lastError:(error as Error).message});
    this.app.ephemeral.set('automationError','One or more jobs need attention; other schedules continue.');
    return;
   }
  }
 }
 start(){this.timer=setInterval(()=>void this.tick().catch(error=>this.app.ephemeral.set('automationError',String(error))),1000);this.timer.unref();}
 close(){this.closed=true;clearInterval(this.timer);}
}
