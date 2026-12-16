import {closeRustHarness} from './rust-harness.ts';
import {inspectCodeSettings} from './code-settings.ts';
import {researchSourcePolicy} from '../../packages/contracts/src/research-policy.ts';
import {collectToolActivities,toolActivityEvents} from '../../packages/contracts/src/tool-activity.ts';
import {availableStyles,styleChoice} from '../../packages/contracts/src/response-styles.ts';
import {listWorkspaceRuns} from './workspace-runs.ts';
import {requestEdition} from '../runtime/edition.ts';
import {sessionCommand} from './control.ts';
import {activeMessages} from './context.ts';
import {generate} from '../providers/adapter.ts';
import {resolveProvider} from '../providers/credentials.ts';
import {hookSchema,lifecycleEvents} from '../runtime/hooks.ts';
import {randomUUID} from 'node:crypto';
import type {FastifyInstance} from 'fastify';import type {AppContext} from '../app.ts';import {Agent} from './orchestrator.ts';import {ToolRegistry} from '../tools/registry.ts';import {z} from 'zod';
import {readResearch,researchSnapshot,sourceInventory,researchEvidence} from '../research/state.ts';
import {draftList} from '../artifacts/checkpoints.ts';
import {pendingApprovals} from '../tools/approvals.ts';
import {pendingQuestion,answerQuestion,questionAnswersSchema} from '../tools/questions.ts';
import {MessageQueue} from './message-queue.ts';
import {conversationPlans,planGate,resolvePlanFromUser} from './plan-approval.ts';
export function registerAgentRoutes(app:FastifyInstance,context:AppContext,tools:ToolRegistry){
 const agent=new Agent(context,tools);app.decorate('agent',agent);app.addHook('onClose',async()=>{for(const run of agent.states.values())agent.cancel(run.id);await Promise.all([...agent.tasks.values()]);await closeRustHarness(context);});
 const queue=new MessageQueue(context,agent);context.ephemeral.set('messageQueue',queue);app.addHook('onClose',async()=>queue.close());
 context.ephemeral.set('agent',agent);
 app.get('/api/conversations/:id/plans',async(request:any,reply)=>{const chat=agent.conversation(request.params.id);if(!chat)return reply.code(404).send({error:'Conversation not found'});return {plans:conversationPlans(context,chat.id,!!chat.incognito),gate:planGate(context,chat.id)??null};});
 app.post('/api/conversations/:id/plans/:plan/approve',async(request:any,reply)=>{
  const {revision}=z.object({revision:z.number().int().positive()}).strict().parse(request.body);
  const chat=agent.conversation(request.params.id);if(!chat)return reply.code(404).send({error:'Conversation not found'});
  const waiting=context.ephemeral.has('plan-waiter:'+request.params.plan);if(!waiting&&chat.activeRunId&&agent.getRun(chat.activeRunId)?.status==='running')return reply.code(409).send({error:'The previous response is still stopping. Approve again when it has stopped.'});
  const result=resolvePlanFromUser(context,chat,request.params.plan,revision,true);
  if(result.resumed)return result;
  const run=await agent.start({conversationId:chat.id,approvedPlanId:result.plan.id,taskMode:'chat',model:chat.model,providerId:chat.providerId,edition:requestEdition(request)});
  return {...result,run};
 });
 app.post('/api/conversations/:id/plans/:plan/changes',async(request:any,reply)=>{const body=z.object({revision:z.number().int().positive(),feedback:z.string().trim().min(1).max(4000)}).strict().parse(request.body);const chat=agent.conversation(request.params.id);if(!chat)return reply.code(404).send({error:'Conversation not found'});return resolvePlanFromUser(context,chat,request.params.plan,body.revision,false,body.feedback);});
 app.get('/api/conversations/:id/hooks',async(request:any)=>{const chat=agent.conversation(request.params.id);if(!chat||chat.incognito)throw new Error('Choose a saved conversation');return {pluginHooks:context.store.list('plugin_hooks').filter(item=>context.store.get('plugins',item.pluginId)?.enabled!==false).map(item=>({...item,pluginName:context.store.get('plugins',item.pluginId)?.name})),events:lifecycleEvents,hooks:context.store.list('lifecycle_hooks').filter(item=>item.conversationId===chat.id),tools:[...tools.tools.keys()].filter(name=>!name.startsWith('lifecycle_')&&!['toolkit','programmatic_tools'].includes(name))};});
 app.post('/api/conversations/:id/hooks',async(request:any)=>{const chat=agent.conversation(request.params.id);if(!chat||chat.incognito)throw new Error('Choose a saved conversation');const hook=hookSchema.parse(request.body);if(!tools.tools.has(hook.tool)||hook.tool.startsWith('lifecycle_')||['toolkit','programmatic_tools'].includes(hook.tool))throw new Error('Choose an executable hook target');return context.store.put('lifecycle_hooks',{...hook,id:randomUUID(),conversationId:chat.id});});
 app.delete('/api/conversations/:id/hooks/:hook',async(request:any)=>{const hook=context.store.get('lifecycle_hooks',request.params.hook);if(!hook||hook.conversationId!==request.params.id)throw new Error('Hook not found in this conversation');context.store.delete('lifecycle_hooks',hook.id);return {removed:true};});
 app.get<{Params:{id:string}}>('/api/conversations/:id/code-settings',async(request,reply)=>{
  const chat=agent.conversation(request.params.id);
  if(!chat||chat.trashedAt||chat.mode!=='code')return reply.code(404).send({error:'Code conversation not found'});
  return inspectCodeSettings(context,chat,requestEdition(request));
 });
 app.patch<{Params:{id:string}}>('/api/conversations/:id/response-style',async(request,reply)=>{
  const chat=agent.conversation(request.params.id);
  if(!chat||chat.trashedAt)return reply.code(404).send({error:'Conversation not found'});
  if(chat.activeRunId&&agent.getRun(chat.activeRunId)?.status==='running')return reply.code(409).send({error:'Change the response style when the current response finishes.'});
  const {id}=z.object({id:styleChoice.nullable()}).strict().parse(request.body);
  if(id&&!availableStyles(context.store.get('settings','main')?.responseStyles).some(style=>style.id===id))return reply.code(400).send({error:'Choose an available response style'});
  const saved={...chat,responseStyleId:id};
  if(chat.incognito)context.ephemeral.set(chat.id,saved);
  else context.store.put('conversations',saved);
  return {responseStyleId:id};
 });
 app.get('/api/conversations/:id/queue',async(request:any)=>{if(!agent.conversation(request.params.id))throw new Error('Conversation not found');return {messages:queue.list(request.params.id)};});
 app.post('/api/conversations/:id/regenerate-title',async(request:any,reply)=>{
  const chat=agent.conversation(request.params.id);
  if(!chat)return reply.code(404).send({error:'Conversation not found'});
  const history=activeMessages(chat).filter((m:any)=>['user','assistant'].includes(m.role)&&String(m.content??'').trim()).slice(-6);
  const firstUser=history.find((m:any)=>m.role==='user')?.content??history[0]?.content??'';
  const fallbackTitle=String(firstUser).replace(/\s+/g,' ').trim().slice(0,60)||'New conversation';
  let title='';
  const settings=context.store.get('settings','main');
  const providerId=chat.providerId||settings?.providerId;
  const model=chat.model||settings?.model;
  const provider=providerId?context.store.get('providers',providerId):undefined;
  if(provider&&model&&history.length){
   try{
    const excerpt=history.map((m:any)=>`${m.role}: ${String(m.content??'').slice(0,400)}`).join('\n');
    let out='';
    for await(const chunk of generate(resolveProvider(context,provider as any),{model,messages:[{role:'system',content:'Generate a concise 3 to 6 word title for this conversation. Return only the title with no quotes or markdown.'},{role:'user',content:excerpt}],maxTokens:32,thinking:false},AbortSignal.timeout(12000))){
     if(chunk.type==='content'&&chunk.text)out+=chunk.text;
    }
    title=out.replace(/[\r\n]+/g,' ').replace(/^["'`#*:\s]+|["'`#*:\s]+$/g,'').trim().slice(0,120);
   }catch{}
  }
  const nextTitle=title||fallbackTitle;
  const updated=chat.incognito?{...chat,title:nextTitle}:context.store.put('conversations',{...chat,title:nextTitle});
  if(chat.incognito)context.ephemeral.set(chat.id,updated);
  return {title:nextTitle,conversation:updated};
 });
 app.delete('/api/conversations/:id/queue/:job',async(request:any)=>({cancelled:queue.cancel(request.params.id,request.params.job)}));
 app.patch('/api/conversations/:id/queue/:job',async(request:any)=>queue.update(request.params.id,request.params.job,z.string().min(1).max(200000).parse(request.body.content)));
 app.post('/api/conversations/:id/queue/resume',async(request:any)=>queue.resume(request.params.id));
 app.post('/api/conversations/:id/queue/:job/interrupt',async(request:any)=>queue.interrupt(request.params.id,request.params.job));
 const scopedResearch=(request:any)=>{const record=readResearch(context,request.params.id);return record&&record.conversationId===request.query.conversationId&&agent.conversation(record.conversationId)?record:undefined;};
 app.get('/api/research/:id',async(request:any,reply)=>{const record=scopedResearch(request);return record?researchSnapshot(record):reply.code(404).send({error:'Research not found in this conversation'});});
 app.get('/api/research/:id/inventory',async(request:any,reply)=>{const record=scopedResearch(request);if(!record)return reply.code(404).send({error:'Research not found in this conversation'});return reply.header('Content-Type','text/markdown; charset=utf-8').header('Content-Disposition','attachment; filename="research-sources.md"').send(sourceInventory(record));});
 app.get('/api/research/:id/evidence',async(request:any,reply)=>{
  const record=scopedResearch(request);
  if(!record)return reply.code(404).send({error:'Research not found in this conversation'});
  const query=z.object({conversationId:z.string(),format:z.enum(['json','md']).default('json'),notes:z.enum(['true','false']).default('false')}).strict().parse(request.query);
  const withNotes=query.notes==='true';
  const output=query.format==='json'?JSON.stringify(researchEvidence(record,withNotes),null,2):sourceInventory(record,withNotes);
  return reply.header('Cache-Control','no-store').header('X-Content-Type-Options','nosniff')
   .header('Content-Type',query.format==='json'?'application/json; charset=utf-8':'text/markdown; charset=utf-8')
   .header('Content-Disposition','attachment; filename="horizon-research-evidence.'+query.format+'"').send(output);
 });
 app.get('/api/tools',async()=>{await context.runtime?.checking;return tools.catalog();});
 app.get('/api/artifact-drafts',async(request:any,reply)=>{const conversation=agent.conversation(String(request.query.conversationId??''));if(!conversation)return reply.code(404).send({error:'Conversation not found'});return {drafts:draftList(context,conversation.id,!!conversation.incognito)};});
 app.get('/api/artifact-drafts/:id',async(request:any,reply)=>{const conversation=agent.conversation(String(request.query.conversationId??''));const draft=conversation&&draftList(context,conversation.id,!!conversation.incognito).find(item=>item.id===request.params.id);if(!draft)return reply.code(404).send({error:'Draft not found in this conversation'});return draft;});
 const input=z.object({clientRequestId:z.uuid().optional(),researchScope:researchSourcePolicy.optional(),researchStrategy:z.enum(["standard","deep_search","deep_research"]).optional(),researchTarget:z.number().int().min(100).max(200).optional(),researchResumeId:z.string().optional(),content:z.string().max(200000).optional(),taskMode:z.enum(['chat','plan','goal','sketch','presentation','pdf','excel','slides','computer','browser']).optional(),mode:z.enum(['chat','cowork','code']).optional(),tutoringMode:z.enum(['adaptive','direct','socratic']).optional(),webSearchEnabled:z.boolean().optional(),conversationId:z.string().optional(),projectId:z.string().optional(),activeArtifactId:z.string().optional(),activeDraftId:z.string().optional(),providerId:z.string().optional(),model:z.string().max(300).optional(),incognito:z.boolean().optional(),thinking:z.boolean().optional(),reasoningEffort:z.enum(['none','minimal','low','medium','high','xhigh']).optional(),toolsEnabled:z.boolean().optional(),useMemory:z.boolean().optional(),timeZone:z.string().max(100).optional(),skillIds:z.array(z.string()).max(10).optional(),enabledToolNames:z.array(z.string()).optional(),branchParentId:z.string().nullable().optional(),retryMessageId:z.string().optional(),attachments:z.array(z.any()).max(8).optional()}).strict();
 app.post('/api/runs',async(request)=>{
  const parsed=input.parse(request.body);
  const data={...parsed,requestConversationId:parsed.conversationId??null,edition:requestEdition(request)};
  const accepted=agent.accepted(data);if(accepted)return accepted;
  const command=await sessionCommand(context,agent,data);if(command)return command;
  const chat=data.conversationId?agent.conversation(data.conversationId):undefined;
  return chat?.activeRunId&&agent.getRun(chat.activeRunId)?.status==='running'?queue.enqueue(data):agent.start(data);
 });
 app.get('/api/workspace/runs',async()=>({runs:listWorkspaceRuns(context,agent)}));
 app.get('/api/runs/:id',async(request:any,reply)=>{const run=agent.getRun(request.params.id);if(!run)return reply.code(404).send({error:'Run not found'});return {id:run.id,status:run.status,phase:run.phase,error:run.error,conversationId:run.conversationId};});
 app.get('/api/conversations/:id/inference-diagnostics',async(request:any)=>({rounds:context.store.list('inference_rounds').filter(item=>item.conversationId===request.params.id).slice(0,100)}));
 app.get('/api/runs/:id/state',async(request:any,reply)=>{const run=agent.getRun(request.params.id);if(!run)return reply.code(404).send({error:'Run not found'});const sequence=run.sequence??0;const messages=run.messageStates?[...run.messageStates.values()]:[];const activities=collectToolActivities(run.events??[],run.id);return {sessionId:run.conversationId,turnId:run.id,headId:agent.conversation(run.conversationId)?.headId,sequence,status:run.status,phase:run.phase,error:run.error,startedAt:run.startedAt,messages,activities,approvals:pendingApprovals(context,run.id),question:pendingQuestion(context,run.id)};});
 app.post('/api/runs/:id/cancel',async(request:any)=>agent.cancel(request.params.id));
 app.post('/api/runs/:id/steer',async(request:any)=>agent.steer(request.params.id,z.string().trim().min(1).max(20000).parse(request.body?.message)));
 app.get('/api/conversations/:id/agents',async(request:any)=>{if(!agent.conversation(request.params.id))throw new Error('Conversation not found');const tasks=context.store.list('agent_tasks'),allowed=new Set([request.params.id]);for(let level=0;level<4;level++)for(const task of tasks)if(allowed.has(task.parentConversationId))allowed.add(task.childConversationId);return {agents:tasks.filter(task=>allowed.has(task.parentConversationId)).map(task=>{const chat=agent.conversation(task.childConversationId),run=agent.getRun(chat?.activeRunId??task.runId);return {id:task.id,parentConversationId:task.parentConversationId,conversationId:task.childConversationId,task:task.task,status:run?.status??'interrupted',runId:run?.id,error:run?.error};})};});
 app.get('/api/runs/:id/question',async(request:any)=>({question:pendingQuestion(context,request.params.id)}));
 app.post('/api/runs/:id/question',async(request:any)=>{const body=z.object({questionId:z.string(),answers:questionAnswersSchema}).strict().parse(request.body);return answerQuestion(context,request.params.id,body.questionId,body.answers);});
 app.get('/api/runs/:id/log',async(request:any)=>{return agent.events(request.params.id,0,request.query.tools==='true'?toolActivityEvents:undefined);});
 app.get('/api/runs/:id/events',async(request:any,reply)=>{
  const id=request.params.id;const run=agent.getRun(id);if(!run)return reply.code(404).send({error:'Run not found'});reply.hijack();reply.raw.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
  let cursor=Number(request.headers['last-event-id']??request.query.after??0);const write=(event:any)=>{if(event.sequence<=cursor||reply.raw.destroyed)return;cursor=event.sequence;reply.raw.write(`id: ${event.sequence}\ndata: ${JSON.stringify(event)}\n\n`);};
  const listener=(event:any)=>{write(event);if(event.type==='run.completed')reply.raw.end();};agent.emitter.on(id,listener);for(const event of agent.events(id,cursor))write(event);if(run.status!=='running'){agent.emitter.off(id,listener);reply.raw.end();return;}const heartbeat=setInterval(()=>{if(!reply.raw.destroyed)reply.raw.write(': heartbeat\n\n');},10000);reply.raw.on('close',()=>{clearInterval(heartbeat);agent.emitter.off(id,listener);});
 });
 return agent;
}
