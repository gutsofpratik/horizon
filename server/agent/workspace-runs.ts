import type {AppContext} from '../app.ts';
import type {Agent} from './orchestrator.ts';
import {pendingApprovals} from '../tools/approvals.ts';
import {pendingQuestion} from '../tools/questions.ts';
import {planGate} from './plan-approval.ts';
import {projectKey} from '../tools/files.ts';
import {activeMessages} from './context.ts';

export function listWorkspaceRuns(context:AppContext,agent:Agent){
 const chats=new Map(context.store.list('conversations',true).filter(chat=>!chat.incognito&&!chat.trashedAt).map(chat=>[chat.id,chat]));
 const goals=context.store.list('goals').filter(goal=>chats.has(goal.conversationId));
 const goalRuns=new Map(goals.filter(goal=>goal.lastRunId).map(goal=>[goal.lastRunId,goal.id]));
 const goalJobs=new Map(goals.filter(goal=>goal.pendingQueueId).map(goal=>[goal.pendingQueueId,goal.id]));
 const scheduled=context.store.list('automation_occurrences');
 const scheduledRuns=new Map(scheduled.filter(item=>item.runId).map(item=>[item.runId,item.id]));
 const scheduledJobs=new Map(scheduled.filter(item=>item.queueId).map(item=>[item.queueId,item.id]));
 const history=context.store.list('runs').filter(run=>{
  const chat=chats.get(run.conversationId);
  return chat&&['cowork','code'].includes(run.mode??chat.mode);
 }).sort((a,b)=>Number(b.status==='running')-Number(a.status==='running')||String(b.startedAt??b.updatedAt).localeCompare(String(a.startedAt??a.updatedAt)));
 const recent=history.filter(run=>run.status!=='running').slice(0,60);
 const branches=new Map<string,Set<string>>();
 return [...history.filter(run=>run.status==='running'),...recent].map(stored=>{
  const chat=chats.get(stored.conversationId)!;
  const run=agent.getRun(stored.id)??stored;
  if(!branches.has(chat.id))branches.set(chat.id,new Set(activeMessages(context.store.get('conversations',chat.id)??{}).map(message=>message.id)));
  const branch=branches.get(chat.id)!;
  const outputs=new Map<string,{fileId:string;name:string}>();
  let anchor:string|undefined;
  for(const event of agent.events(run.id,0,['message.completed','file.created'])){
   if(event.type==='message.completed'&&branch.has(event.data?.message?.id))anchor=event.data.message.id;
   if(event.type!=='file.created'||typeof event.data?.id!=='string')continue;
   const file=context.store.get('files',event.data.id);
   if(file&&!file.sourceFileId&&file.scope===projectKey({projectId:chat.projectId,conversationId:chat.id}))outputs.set(file.id,{fileId:file.id,name:file.name});
  }
  const active=run.status==='running'&&chat.activeRunId===run.id;
  const approvals=active?pendingApprovals(context,run.id).length:0;
  const question=active&&!!pendingQuestion(context,run.id);
  const gate=active?planGate(context,chat.id):undefined;
  return {
   id:run.id,conversationId:chat.id,title:chat.title??'New conversation',projectId:chat.projectId,
   status:run.status,phase:run.phase,mode:stored.mode??chat.mode,startedAt:run.startedAt,finishedAt:run.finishedAt,
   active,approvals,question,plan:gate?.status==='awaiting_approval',anchor,outputs:[...outputs.values()].slice(0,20),
   goalId:goalRuns.get(run.id)??goalJobs.get(stored.queueJobId),
   scheduleId:scheduledRuns.get(run.id)??scheduledJobs.get(stored.queueJobId),
  };
 });
}
