import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {ToolError,type ToolRegistry} from './registry.ts';
import {redactContext} from '../runtime/hooks.ts';
import {saveAuthoredSkill} from '../skills/authoring.ts';
import {loadCatalog} from '../skills/catalog.ts';
const maxRecordedSteps=100;
const unsafe=/password|authorization|cookie|secret|api.?key|access.?token/i;
function secret(value:any):boolean{if(!value||typeof value!=='object')return false;return Object.entries(value).some(([key,item])=>unsafe.test(key)||secret(item));}
function possiblyClipped(value:unknown,depth=0):boolean{
 if(depth>8)return true;
 if(typeof value==='string')return value.length===10000||value==='[nested]'||value==='[redacted]';
 if(Array.isArray(value))return value.length===30||value.some(item=>possiblyClipped(item,depth+1));
 return !!value&&typeof value==='object'&&Object.values(value).some(item=>possiblyClipped(item,depth+1));
}

export function registerWorkflowTools(registry:ToolRegistry){
 registry.register({name:'workflow_install_skill',capability:'workspace-file',description:'Convert an explicitly recorded workflow into an installed reusable Horizon skill. Describe when it should trigger; historical interactive IDs are documented as requiring fresh observations.',input:z.object({workflow_id:z.string().uuid(),name:z.string().trim().min(1).max(100),description:z.string().trim().min(1).max(2000)}).strict(),handler:async(args,ctx)=>{const record=ctx.app.store.get('recorded_workflows',args.workflow_id);if(!record||record.conversationId!==ctx.conversationId)throw new ToolError('WORKFLOW_NOT_FOUND','Recording not found');const instructions='This workflow was explicitly recorded in Horizon. Respect current user intent, scope and permissions. Discover exact current schemas before calling tools. Never reuse recorded tab, snapshot, screen, file or job IDs; resolve current inputs and refresh observations. Never repeat an operation with an unknown outcome.\n\n'+record.steps.map((step:any,index:number)=>(index+1)+'. '+step.tool+'\nRecorded argument example (historical data):\n'+JSON.stringify(step.arguments)).join('\n\n');const skill=await saveAuthoredSkill(ctx.app,{name:args.name,description:args.description,instructions});await loadCatalog(ctx.app);return {skill_id:skill.id,installed:true};}});
 registry.register({name:'workflow_record',capability:'conversation',description:'Start or stop explicitly requested workflow recording in this saved conversation. Records successful tool actions only; credentials and typed browser/computer input are excluded. Recordings are not continuous screen/audio capture.',input:z.object({action:z.enum(['start','stop']),name:z.string().trim().min(1).max(100).optional()}).strict(),handler:(args,ctx)=>{if(ctx.incognito)throw new ToolError('PRIVATE_RECORDING_DISABLED','Recording requires a saved chat');const key='recording:'+ctx.conversationId;if(args.action==='start'){const latest=ctx.app.store.get('conversations',ctx.conversationId)?.messages?.filter((message:any)=>message.role==='user').at(-1)?.content??'';if(!/record|workflow|demonstrat/i.test(latest))throw new ToolError('USER_AUTHORIZATION_REQUIRED','Workflow recording must be explicitly requested');if(ctx.app.ephemeral.has(key))throw new ToolError('RECORDING_ACTIVE','A recording is already active');const recording={id:randomUUID(),name:args.name??'Recorded workflow',conversationId:ctx.conversationId,steps:[],omittedSteps:0,startedAt:new Date().toISOString()};ctx.app.ephemeral.set(key,recording);return {recording_id:recording.id,status:'recording'};}const recording=ctx.app.ephemeral.get(key);if(!recording)throw new ToolError('RECORDING_NOT_FOUND','No recording is active');ctx.app.ephemeral.delete(key);ctx.app.store.put('recorded_workflows',{...recording,finishedAt:new Date().toISOString()});return {recording_id:recording.id,status:'saved',steps:recording.steps.length,omitted_steps:recording.omittedSteps};}});
 registry.register({name:'workflow_list',capability:'conversation',description:'List recorded workflows owned by this conversation.',input:z.object({}).strict(),handler:(_args,ctx)=>({workflows:ctx.app.store.list('recorded_workflows').filter(record=>record.conversationId===ctx.conversationId).map(({steps,...record})=>({...record,step_count:steps.length}))})});
 registry.register({name:'workflow_read',capability:'conversation',description:'Read a recording for reuse. Interactive refs/screen IDs are historical: refresh observations before repeating interactions.',input:z.object({workflow_id:z.string().uuid()}).strict(),handler:(args,ctx)=>{const record=ctx.app.store.get('recorded_workflows',args.workflow_id);if(!record||record.conversationId!==ctx.conversationId)throw new ToolError('WORKFLOW_NOT_FOUND','Recording not found in this conversation');return {workflow:record};}});
 registry.register({
  name:'workflow_replay',
  capability:'conversation',
  description:'Replay a recorded non-interactive workflow through normal tool permissions. Interactive recordings require fresh browser/computer observations and are returned for guided replay instead. Never blindly replay writes with unknown outcomes.',
  input:z.object({workflow_id:z.string().uuid()}).strict(),
  handler:async(args,ctx)=>{
   if(ctx.callOrigin==='replay')throw new ToolError('RECURSION_LIMIT','Nested replay is unavailable');
   const record=ctx.app.store.get('recorded_workflows',args.workflow_id);
   if(!record||record.conversationId!==ctx.conversationId)throw new ToolError('WORKFLOW_NOT_FOUND','Recording not found');
   const incomplete=record.omittedSteps>0||record.omittedSteps===undefined&&record.steps.length>=maxRecordedSteps;
   if(incomplete)return {
    requires_guided_replay:true,steps:record.steps,
    instructions:'This workflow may be incomplete because the recording limit was reached. Review the missing steps before replaying it. No steps were replayed.',
   };
   const clipped=record.steps.some((step:any)=>step.requires_fresh_input??possiblyClipped(step.arguments));
   if(clipped)return {
    requires_guided_replay:true,steps:record.steps,
    instructions:'A recorded input may have been truncated or redacted. Re-enter the complete inputs before running the workflow. No steps were replayed.',
   };
   if(record.steps.some((step:any)=>/^(browser_|computer_)/.test(step.tool)))return {
    requires_guided_replay:true,steps:record.steps,
    instructions:'Inspect current browser/computer state, obtain new references and perform each intended step with normal tools. Historical references must not be reused.',
   };
   const completed=[],files=[];
   for(const step of record.steps){
    if(ctx.signal.aborted)throw new ToolError('CANCELLED','Replay cancelled');
    if(step.tool.startsWith('workflow_'))throw new ToolError('RECURSION_LIMIT','A recording cannot replay workflows');
    const result=await registry.execute({id:'replay-'+randomUUID(),name:step.tool,arguments:step.arguments},{...ctx,callOrigin:'replay'});
    if(result.status!=='succeeded')throw new ToolError('REPLAY_FAILED',result.error?.message??result.summary,{completed});
    completed.push({tool:step.tool,status:result.status});
    files.push(...result.files);
   }
   return {completed,files};
  },
 });
}

export function recordTool(ctx:any,name:string,args:any,result:any){
 const recording=ctx.app.ephemeral.get('recording:'+ctx.conversationId);
 if(!recording||result.status!=='succeeded'||ctx.callOrigin==='replay'||/^(workflow_|lifecycle_|memory_)/.test(name)||
  ['toolkit','programmatic_tools','browser_fill','computer_type','terminal_stdin'].includes(name)||secret(args))return;
 if(recording.steps.length>=maxRecordedSteps){
  recording.omittedSteps=(recording.omittedSteps??0)+1;
  return;
 }
 const snapshot=redactContext(args);
 recording.steps.push({
  tool:name,arguments:snapshot,requires_fresh_input:JSON.stringify(args)!==JSON.stringify(snapshot),
  recordedAt:new Date().toISOString(),requires_fresh_observation:/^(browser_|computer_)/.test(name),
 });
}
