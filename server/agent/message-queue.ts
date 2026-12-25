import {randomUUID} from 'node:crypto';import type {AppContext} from '../app.ts';import type {Agent} from './orchestrator.ts';
export class MessageQueue {
 private temporary=new Map<string,any>();private draining=new Set<string>();private interrupting=new Set<string>();private closed=false;private sequence=0;
 constructor(private app:AppContext,private agent:Agent){
  const runsByJob=new Map(app.store.list('runs').filter(run=>run.queueJobId).map(run=>[run.queueJobId,run]));
  for(const job of app.store.list('message_queue').filter(j=>['queued','running','paused'].includes(j.status))){
   const run=runsByJob.get(job.id)??(job.runId?app.store.get('runs',job.runId):undefined);
   if(run||job.runId||job.status==='running'||job.recoveryPreviousStatus==='running'){
    const finished=run&&['completed','cancelled','failed'].includes(run.status);
    this.save({...job,runId:run?.id??job.runId,status:finished?run.status:'interrupted',finishedAt:run?.finishedAt??new Date().toISOString(),error:finished?run.error:'Horizon restarted after this message was accepted. You can retry it from the conversation.'});
   }else if(job.status==='queued'&&!job.input?.automationOccurrence){
    this.save({...job,status:'paused',error:'Server restarted. Resume when ready.'});
   }
  }
 }
 discardConversation(conversationId:string){
  const jobs=this.all().filter(job=>job.conversationId===conversationId);
  this.app.store.transaction(()=>{
   for(const job of jobs){
    const id=job.input?.automationOccurrence;
    if(id){
     const occurrence=this.app.store.get('automation_occurrences',id);
     if(occurrence&&occurrence.queueId===job.id){
      const active=['queued','paused','running'].includes(job.status);
      this.app.store.put('automation_occurrences',{...occurrence,runId:job.runId??occurrence.runId,
       status:active?'cancelled':job.status,finishedAt:job.finishedAt??new Date().toISOString()});
     }
    }
    if(!job.incognito)this.app.store.delete('message_queue',job.id);
   }
  });
  for(const job of jobs)if(job.incognito)this.temporary.delete(job.id);
 }
 private save(job:any){if(['completed','cancelled','failed','interrupted'].includes(job.status)){const old=this.all().filter(j=>j.conversationId===job.conversationId&&['completed','cancelled','failed','interrupted'].includes(j.status)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(49);for(const item of old){if(item.incognito)this.temporary.delete(item.id);else this.app.store.delete('message_queue',item.id);}}if(job.incognito)this.temporary.set(job.id,job);else this.app.store.put('message_queue',job);return job;}
 private all(){return [...this.app.store.list('message_queue'),...this.temporary.values()];}
 list(conversationId:string){return this.all().filter(job=>job.conversationId===conversationId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.sequence-b.sequence).map(({input,...job})=>({...job,content:input.content}));}
 private conversation(id:string){const conversation=this.agent.conversation(id);if(!conversation)throw new Error('Conversation not found');return conversation;}
 enqueue(input:any){const accepted=this.agent.accepted(input);if(accepted)return accepted;const conversation=this.conversation(input.conversationId);if(!input.content?.trim()&&!input.attachments?.length)throw new Error('Write a queued message');if(input.retryMessageId||Object.hasOwn(input,'branchParentId'))throw new Error('Finish the current response before retrying or editing a branch');if(this.list(conversation.id).filter(j=>['queued','paused'].includes(j.status)).length>=20)throw new Error('This conversation already has 20 queued messages');
  const {clientRequestId,requestConversationId,...payload}=input;
  const job={id:randomUUID(),conversationId:conversation.id,incognito:!!conversation.incognito,status:'queued',createdAt:new Date().toISOString(),sequence:++this.sequence,input:{...payload,incognito:!!conversation.incognito}};
  const result={queued:true,queueId:job.id,conversationId:conversation.id};
  this.app.store.transaction(()=>{
   this.save(job);
   this.agent.recordSubmission({clientRequestId,requestConversationId,conversationId:conversation.id},result,job.incognito);
  });
  void this.drain(conversation.id);
  return result;
 }
 cancel(conversationId:string,id:string){const job=this.all().find(j=>j.id===id&&j.conversationId===conversationId);if(!job||!['queued','paused'].includes(job.status))throw new Error('Queued message is no longer editable');return this.save({...job,status:'cancelled',input:{...job.input,attachments:[]}}).id;}
 update(conversationId:string,id:string,content:string){const job=this.all().find(j=>j.id===id&&j.conversationId===conversationId);if(!job||!['queued','paused'].includes(job.status))throw new Error('Queued message is no longer editable');if(!content.trim()||content.length>200000)throw new Error('Invalid queued message');this.save({...job,input:{...job.input,content}});return {updated:true};}
 resume(conversationId:string){this.conversation(conversationId);for(const job of this.all().filter(j=>j.conversationId===conversationId&&j.status==='paused'))this.save({...job,status:'queued',error:undefined});void this.drain(conversationId);return {resumed:true};}
 async interrupt(conversationId:string,id:string){
  const conversation=this.conversation(conversationId),job=this.all().find(item=>item.id===id&&item.conversationId===conversationId);
  if(!job||!['queued','paused'].includes(job.status))throw new Error('Queued message is no longer pending');
  if(this.interrupting.has(conversationId))throw new Error('An interruption is already in progress');
  this.interrupting.add(conversationId);
  try{
   this.pause(conversationId);
   const run=conversation.activeRunId&&this.agent.getRun(conversation.activeRunId);
   if(run?.status==='running'){this.agent.cancel(run.id);await this.agent.wait(run.id);}
   if(this.closed)throw new Error('Queue stopped before the message could start');
   const current=this.all().find(item=>item.id===id&&item.conversationId===conversationId);
   if(!current||!['queued','paused'].includes(current.status))throw new Error('Queued message changed while stopping the previous response');
   this.save({...current,status:'queued',error:undefined});await this.drain(conversationId);
   return {interrupted:true,queueId:id};
  }finally{this.interrupting.delete(conversationId);}
 }
 pause(conversationId:string){this.conversation(conversationId);for(const job of this.all().filter(j=>j.conversationId===conversationId&&j.status==='queued'))this.save({...job,status:'paused',error:'Paused while the active agent was interrupted'});return {paused:true};}
 settled(run:any,status:string){const job=this.all().find(j=>j.runId===run.id&&j.status==='running');if(job)this.save({...job,status,finishedAt:new Date().toISOString()});if(status!=='completed'){for(const queued of this.all().filter(j=>j.conversationId===run.conversationId&&j.status==='queued'))this.save({...queued,status:'paused',error:'Previous response '+status+'. Resume when ready.'});}else queueMicrotask(()=>void this.drain(run.conversationId));}
 async drain(conversationId:string){if(this.closed||this.draining.has(conversationId))return;this.draining.add(conversationId);try{const conversation=this.agent.conversation(conversationId);if(!conversation)return;if(conversation.activeRunId&&this.agent.getRun(conversation.activeRunId)?.status==='running')return;const job=this.all().filter(j=>j.conversationId===conversationId&&j.status==='queued').sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.sequence-b.sequence)[0];if(!job)return;try{const run=await this.agent.start({...job.input,queueJobId:job.id});const current=this.all().find(item=>item.id===job.id);if(this.closed||!current||current.status==='cancelled'){this.agent.cancel(run.id);if(current&&!this.closed)this.save({...current,runId:run.id});return;}this.save({...current,status:'running',runId:run.id});}catch(error){const current=this.all().find(item=>item.id===job.id);if(this.closed||!current||current.status==='cancelled')return;this.save({...current,status:'failed',error:(error as Error).message});for(const queued of this.all().filter(j=>j.conversationId===conversationId&&j.status==='queued'))this.save({...queued,status:'paused',error:'A queued message failed to start. Resume when ready.'});}}finally{this.draining.delete(conversationId);}}
 close(){this.closed=true;this.temporary.clear();}
}
