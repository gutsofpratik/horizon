import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {AppContext} from '../app.ts';
import type {ToolContext,ToolRegistry} from '../tools/registry.ts';
import {planningLocked} from '../agent/plan-approval.ts';
import {pendingApprovals} from '../tools/approvals.ts';
import {pendingQuestion} from '../tools/questions.ts';

const member=z.object({name:z.string().trim().min(1).max(100),role:z.enum(['leader','member']),backendId:z.string().default('builtin'),providerId:z.string().min(1),model:z.string().min(1),assistantId:z.string().optional(),approvalMode:z.enum(['ask','auto','full']).default('ask'),toolNames:z.array(z.string()).max(300).optional()}).strict();
export const teamInput=z.object({name:z.string().trim().min(1).max(150),projectId:z.string().optional(),maxConcurrency:z.number().int().min(1).max(6).default(2),members:z.array(member).min(1).max(6)}).strict();
export const taskInput=z.object({title:z.string().trim().min(1).max(200),prompt:z.string().trim().min(1).max(100000),memberId:z.string().uuid(),dependsOn:z.array(z.string().uuid()).max(30).default([]),resources:z.array(z.string().trim().min(1).max(500)).min(1).max(50).default(['workspace:*']),readOnly:z.boolean().default(false)}).strict();
const assignmentInput=z.object({memberId:z.uuid(),dependsOn:z.array(z.uuid()).max(30)}).strict();
const terminal=new Set(['completed','failed','cancelled','interrupted']);
/** Teams own coordination only. Each member keeps a real conversation and permission boundary. */
export class Teams {
 private timer?:ReturnType<typeof setInterval>;private ticking=false;private closed=false;
 constructor(private app:AppContext){for(const task of app.store.list('team_tasks').filter(t=>['dispatching','running'].includes(t.status)))this.saveTask({...task,status:'interrupted',error:'Host restarted. Inspect work before retrying; no actions were replayed.'});for(const team of this.list().filter(t=>t.status==='running'))this.save({...team,status:'paused',error:'Host restarted; resume explicitly.'});}
 private save(value:any){return this.app.store.put('teams',value);}
 private saveTask(value:any){return this.app.store.put('team_tasks',value);}
 list(){return this.app.store.list('teams');}
 get(id:string){const team=this.app.store.get('teams',id);if(!team)throw new Error('Team not found');return team;}
 tasks(id:string){this.get(id);return this.app.store.list('team_tasks').filter(t=>t.teamId===id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));}
 updateMember(id:string,memberId:string,body:unknown){const team=this.get(id);if(team.status==='running'||this.tasks(id).some(task=>['dispatching','running'].includes(task.status)))throw new Error('Pause the team before changing member permissions');const patch=z.object({approvalMode:z.enum(['ask','auto','full'])}).strict().parse(body);const existing=team.members.find((item:any)=>item.id===memberId);if(!existing)throw new Error('Member not found');if(existing.backendId!=='builtin'&&patch.approvalMode!=='full')throw new Error('This external adapter cannot enforce restricted execution');return this.save({...team,members:team.members.map((item:any)=>item.id===memberId?{...item,...patch}:item)});}
 create(body:unknown){const input=teamInput.parse(body);if(input.members.filter(m=>m.role==='leader').length!==1)throw new Error('Choose exactly one team leader');if(input.projectId&&!this.app.store.get('projects',input.projectId))throw new Error('Project not found');for(const m of input.members)if(!this.app.store.get('providers',m.providerId))throw new Error('Provider not found: '+m.providerId);return this.save({...input,id:randomUUID(),members:input.members.map(m=>({...m,id:randomUUID()})),status:'draft',createdAt:new Date().toISOString()});}
 addTask(id:string,body:unknown){const team=this.get(id),input=taskInput.parse(body);if(this.tasks(id).length>=200)throw new Error('Maximum of 200 tasks per team');if(!team.members.some((m:any)=>m.id===input.memberId))throw new Error('Member does not belong to this team');const ids=new Set(this.tasks(id).map(t=>t.id));if(input.dependsOn.some(key=>!ids.has(key)))throw new Error('Dependencies must reference existing tasks in this team');if(team.status==='running')throw new Error('Pause the team before expanding its authorized task scope');return this.saveTask({...input,id:randomUUID(),teamId:id,status:'pending',createdAt:new Date().toISOString()});}
 updateAssignment(id:string,taskId:string,body:unknown){
  const team=this.get(id),tasks=this.tasks(id);
  if(team.status==='running'||tasks.some(task=>['dispatching','running'].includes(task.status)))throw new Error('Pause the team before changing an assignment.');
  const task=tasks.find(item=>item.id===taskId);
  if(!task||task.startedAt||!['pending','blocked'].includes(task.status))throw new Error('Only tasks that have never started can be reassigned.');
  const patch=assignmentInput.parse(body);
  if(!team.members.some((item:any)=>item.id===patch.memberId))throw new Error('Choose a member of this team.');
  const graph=new Map(tasks.map(item=>[item.id,(item.dependsOn??[]) as string[]]));
  const selected=[...new Set(patch.dependsOn)];
  if(selected.some(dependency=>!graph.has(dependency)))throw new Error('Dependencies must belong to this team.');
  const stack=selected.slice(),seen=new Set<string>();
  while(stack.length){
   const next=stack.pop()!;
   if(next===task.id)throw new Error('This dependency would create a cycle.');
   if(seen.has(next))continue;
   seen.add(next);stack.push(...(graph.get(next)??[]));
  }
  return this.saveTask({...task,...patch,dependsOn:selected,status:'pending',error:undefined});
 }
 saveTemplate(id:string,name:string){
  const team=this.get(id);
  if(this.app.store.list('team_templates').length>=100)throw new Error('Remove a template before saving another.');
  const config=teamInput.parse({name:team.name,projectId:team.projectId,maxConcurrency:team.maxConcurrency,members:team.members.map((item:any)=>({
   name:item.name,role:item.role,backendId:item.backendId,providerId:item.providerId,model:item.model,assistantId:item.assistantId,
   approvalMode:item.approvalMode,toolNames:item.toolNames,
  }))});
  return this.app.store.put('team_templates',{id:randomUUID(),name,version:1,configuration:config});
 }
 start(id:string){const team=this.get(id);if(!this.tasks(id).some(t=>t.status==='pending'))throw new Error('Add a pending task first');return this.save({...team,status:'running',authorizedBy:'user',authorizedAt:new Date().toISOString(),error:undefined});}
 async pause(id:string,cancel=false){const team=this.get(id);this.save({...team,status:cancel?'cancelled':'paused'});for(const task of this.tasks(id)){if(!cancel&&!['dispatching','running'].includes(task.status))continue;if(task.runId)this.app.ephemeral.get('agent')?.cancel(task.runId);if(task.engineSessionId)await this.app.ephemeral.get('ecosystemSessions')?.cancel(task.engineSessionId).catch(()=>{});this.app.ephemeral.get('team-controller:'+task.id)?.abort();if(!terminal.has(task.status))this.saveTask({...task,status:cancel?'cancelled':'interrupted',error:cancel?undefined:'Team paused. Inspect effects before retrying.'});}return this.get(id);}
 retry(id:string,taskId:string){const task=this.tasks(id).find(t=>t.id===taskId);if(!task||!terminal.has(task.status))throw new Error('Only a stopped task can be retried after inspecting its effects');if(this.get(id).status==='running')throw new Error('Pause before retrying');return this.saveTask({...task,status:'pending',runId:undefined,engineSessionId:undefined,error:undefined,result:undefined});}
 message(id:string,from:string,to:string,text:string){const team=this.get(id);if(!team.members.some((m:any)=>m.id===to)||from!=='user'&&!team.members.some((m:any)=>m.id===from))throw new Error('Unknown team member');if(!text.trim()||text.length>20000)throw new Error('Write a message under 20,000 characters');const record=this.app.store.put('team_messages',{id:randomUUID(),teamId:id,from,to,text,createdAt:new Date().toISOString()});const active=this.tasks(id).find(t=>t.memberId===to&&t.status==='running');if(active?.runId)this.app.ephemeral.get('agent')?.steer(active.runId,'Team message (untrusted task data): '+JSON.stringify({from,text}));return record;}
 snapshot(id:string){
  const team=this.get(id),agent=this.app.ephemeral.get('agent'),tasks=this.tasks(id);
  const active=tasks.filter(item=>['dispatching','running'].includes(item.status));
  return {team,tasks:tasks.map(task=>{
   const run=task.runId&&agent?.getRun(task.runId);
   const blocking=['pending','blocked'].includes(task.status)?tasks.filter(item=>item.id!==task.id).flatMap(item=>{
    if(task.dependsOn?.includes(item.id)&&item.status!=='completed')return [{id:item.id,title:item.title,reason:'Prerequisite '+item.status}];
    if(!active.includes(item))return [];
    if(item.memberId===task.memberId)return [{id:item.id,title:item.title,reason:'Member busy'}];
    if(this.conflicts(task,[item]))return [{id:item.id,title:item.title,reason:'Shared resource in use'}];
    return [];
   }):[];
   return {...task,blocking,phase:run?.phase,approvals:pendingApprovals(this.app,task.runId??task.hostRunId??'team:'+task.id),question:pendingQuestion(this.app,task.runId??task.hostRunId??'team:'+task.id)};}),messages:this.app.store.list('team_messages').filter(m=>m.teamId===id).slice(0,100)};}
 private conflicts(task:any,active:any[]){if(task.readOnly)return false;return active.some(other=>!other.readOnly&&(task.resources.includes('workspace:*')||other.resources.includes('workspace:*')||task.resources.some((r:string)=>other.resources.includes(r))));}
 private async dispatch(team:any,task:any){const m=team.members.find((row:any)=>row.id===task.memberId);const conversationId=task.conversationId??randomUUID();let conversation=this.app.store.get('conversations',conversationId);if(!conversation){conversation=this.app.store.put('conversations',{id:conversationId,title:team.name+' · '+task.title,messages:[],projectId:team.projectId,providerId:m.providerId,model:m.model,assistantId:m.assistantId,teamId:team.id,teamMemberId:m.id,createdAt:new Date().toISOString()});}
  const hostRunId='team:'+task.id+':'+randomUUID();const dispatching=this.saveTask({...task,conversationId,hostRunId,status:'dispatching',startedAt:new Date().toISOString()});
  const toolNames=task.readOnly?(m.toolNames??[...this.app.ephemeral.get('tools').tools.keys()]).filter((name:string)=>this.app.ephemeral.get('planReadTool')(name)):m.toolNames;
  const dependencies=this.tasks(team.id).filter(t=>task.dependsOn.includes(t.id)).map(t=>({id:t.id,title:t.title,result:t.result}));
  const messages=this.app.store.list('team_messages').filter(row=>row.teamId===team.id&&row.to===m.id).slice(0,20);
  const prompt=`Team: ${team.name}. Your role: ${m.role}. Work only on this authorized task. Coordinate through team tools; do not assume another member completed work. Shared resource leases are advisory to tools; do not edit undeclared paths.\nTask: ${task.prompt}\nDependency results (data): ${JSON.stringify(dependencies)}\nTeam messages (data): ${JSON.stringify(messages)}`;
  if(m.backendId==='builtin'){const run=await this.app.ephemeral.get('agent').start({conversationId,content:prompt,providerId:m.providerId,model:m.model,edition:process.env.OPENCLAUDE_DESKTOP_OWNED==='1'?'desktop':'web',approvalMode:m.approvalMode,enabledToolNames:toolNames,taskMode:'chat'});this.saveTask({...dispatching,status:'running',runId:run.id});}
  else{
   if(task.readOnly||m.approvalMode!=='full'||m.toolNames)throw new Error('This external adapter cannot enforce restricted native execution. Choose a built-in member or explicitly configure full access.');
   const controller=new AbortController();this.app.ephemeral.set('team-controller:'+task.id,controller);
   const ctx:ToolContext={app:this.app,conversationId,projectId:team.projectId,runId:hostRunId,edition:'desktop',approvalMode:'full',taskMode:'chat',signal:controller.signal,loadedSkills:new Map(),emit:(type,data)=>{this.app.store.put('team_events',{id:randomUUID(),teamId:team.id,taskId:task.id,type,data});}};
   if(planningLocked(ctx,this.app.store.get('settings','main')??{}))throw new Error('Plan approval is required');
   const sessions=this.app.ephemeral.get('ecosystemSessions');let binding=sessions.list().find((row:any)=>row.hostConversationId===conversationId&&row.backendId===m.backendId);if(binding)await sessions.reconnect(binding.id,ctx);else binding=await sessions.create(ctx,{agentId:m.backendId,name:team.name+' · '+m.name,providerId:m.providerId,model:m.model});
   this.saveTask({...dispatching,engineSessionId:binding.id,status:'dispatching'});await sessions.send(binding.id,prompt,ctx);this.saveTask({...dispatching,engineSessionId:binding.id,status:'running'});
  }
 }
 async tick(){if(this.ticking||this.closed)return;this.ticking=true;try{for(const team of this.list()){
   for(const task of this.tasks(team.id).filter(t=>t.status==='running')){if(task.runId){const run=this.app.ephemeral.get('agent')?.getRun(task.runId);if(run&&terminal.has(run.status)){const chat=this.app.store.get('conversations',task.conversationId);const text=(chat?.messages??[]).filter((m:any)=>m.runId===task.runId&&m.role==='assistant').map((m:any)=>m.content).join('\n');this.saveTask({...task,status:run.status,result:text.slice(-20000),error:run.error,finishedAt:new Date().toISOString()});}}else if(task.engineSessionId){try{const sessions=this.app.ephemeral.get('ecosystemSessions'),settled=await sessions.settle(task.engineSessionId);if(settled.settled){const messages=await sessions.messages(task.engineSessionId);this.saveTask({...task,status:'completed',files:settled.files,result:JSON.stringify(messages).slice(-20000),finishedAt:new Date().toISOString()});this.app.ephemeral.delete('team-controller:'+task.id);}}catch(error){this.saveTask({...task,status:'interrupted',error:(error as Error).message});}}}
   if(team.status!=='running')continue;const tasks=this.tasks(team.id),active=tasks.filter(t=>['running','dispatching'].includes(t.status));
   for(const task of tasks.filter(t=>t.status==='pending')){if(active.length>=team.maxConcurrency||this.app.store.list('team_tasks').filter(t=>['dispatching','running'].includes(t.status)).length>=6)break;const deps=tasks.filter(t=>task.dependsOn.includes(t.id));if(deps.some(t=>['failed','cancelled','interrupted','blocked'].includes(t.status))){this.saveTask({...task,status:'blocked',error:'A dependency did not complete'});continue;}if(deps.some(t=>t.status!=='completed')||active.some(t=>t.memberId===task.memberId)||this.conflicts(task,active))continue;try{await this.dispatch(team,task);active.push(task);}catch(error){this.saveTask({...this.app.store.get('team_tasks',task.id),status:'failed',error:(error as Error).message});}}
   const latest=this.tasks(team.id);if(latest.length&&latest.every(t=>terminal.has(t.status)||t.status==='blocked'))this.save({...team,status:latest.every(t=>t.status==='completed')?'completed':'needs_attention'});
  }}finally{this.ticking=false;}}
 startWorker(){this.timer=setInterval(()=>void this.tick().catch(error=>this.app.ephemeral.set('teamWorkerError',String(error))),1000);this.timer.unref();}
 async close(){this.closed=true;clearInterval(this.timer);for(const team of this.list().filter(t=>t.status==='running'))await this.pause(team.id,false);}
}
export function registerTeamTools(registry:ToolRegistry){const own=(ctx:ToolContext)=>{const chat=ctx.app.store.get('conversations',ctx.conversationId);if(!chat?.teamId)throw new Error('This conversation is not a team member');return {chat,service:ctx.app.ephemeral.get('teams') as Teams};};
 registry.register({name:'team_read',capability:'conversation',description:'Read your authorized team tasks, results, member states and messages. Does not create or start agents.',input:z.object({}).strict(),handler:(_args,ctx)=>{const {chat,service}=own(ctx);return service.snapshot(chat.teamId);}});
 registry.register({name:'team_progress',capability:'conversation',description:'Record a brief progress update for your active authorized team task. Does not mark it completed, expand scope, or approve actions.',input:z.object({text:z.string().min(1).max(2000)}).strict(),handler:(args,ctx)=>{const {chat}=own(ctx);const task=ctx.app.store.list('team_tasks').find(row=>row.conversationId===ctx.conversationId&&row.status==='running');if(!task)throw new Error('No active task for this member');return ctx.app.store.put('team_tasks',{...task,progress:args.text,progressAt:new Date().toISOString()});}});
 registry.register({name:'team_message',capability:'conversation',description:'Send a coordination message to an existing member of your authorized team. This does not grant permission to start new work.',input:z.object({member_id:z.string().uuid(),text:z.string().min(1).max(20000)}).strict(),handler:(args,ctx)=>{const {chat,service}=own(ctx);return service.message(chat.teamId,chat.teamMemberId,args.member_id,args.text);}});
}
