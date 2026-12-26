import {deliverableIntent} from '../server/agent/deliverable-intent.ts';
import {appendFileSync} from 'node:fs';
import Fastify from 'fastify';
import JSZip from 'jszip';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {evaluationPassed} from '../server/models/evaluation-score.ts';
import {checkToolScenarios,scenarioSchemaHash} from '../server/tools/scenario-coverage.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/storage/database.ts';
import {ToolRegistry} from '../server/tools/registry.ts';
import {registerFileTools,workspaceRoot,digest} from '../server/tools/files.ts';
import {registerExtendedFileTools} from '../server/tools/files-extended.ts';
import {registerCodeAdvancedTools} from '../server/tools/code-advanced.ts';
import {makeTaskScope,scopeAllows} from '../server/tools/task-routing.ts';
import {CodingCompletion} from '../server/agent/coding-completion.ts';
import {buildContext} from '../server/agent/context.ts';
import {IncompleteToolStreamError,normalizeEvents} from '../server/providers/streams.ts';
import {executeToolBatch} from '../server/agent/tool-batch.ts';
import {contextCharacters,hasRunawayOutput} from '../server/agent/token-budget.ts';
import {ModelBalancer} from '../server/models/balancer.ts';
import {EngineEnvironment} from '../server/models/engines.ts';
import {Agent} from '../server/agent/orchestrator.ts';
import {registerAgentRoutes} from '../server/agent/routes.ts';
import {modelToolDefinitions} from '../server/tools/model-interface.ts';
import {sessionCommand} from '../server/agent/control.ts';
import {registerSkillTools} from '../server/skills/tools.ts';
import {shortlistSkills} from '../server/skills/conversation-bindings.ts';
import {registerArtifactTools} from '../server/artifacts/tools.ts';
import {ToolCircuitBreaker} from '../server/agent/tool-circuit-breaker.ts';
import {generate} from '../server/providers/adapter.ts';
import {registerDataTools} from '../server/tools/data.ts';
import {registerDatabaseTools} from '../server/tools/database-tools.ts';
import {recordInferenceRound} from '../server/agent/inference-diagnostics.ts';

async function fixture(fn:(registry:ToolRegistry,ctx:any,root:string)=>Promise<void>){
 const directory=await mkdtemp(join(tmpdir(),'horizon-reliability-'));const store=new Store(':memory:');
 const app:any={dataDirectory:directory,store,ephemeral:new Map(),root:process.cwd()};
 store.put('settings',{id:'main',toolsEnabled:true,approvalMode:'full'});
 const ctx:any={app,conversationId:'fixture',runId:'test',mode:'code',edition:'desktop',approvalMode:'full',signal:new AbortController().signal,loadedSkills:new Map(),emit:()=>{}};
 const registry=new ToolRegistry(app);registerFileTools(registry);registerCodeAdvancedTools(registry);for(const tool of registry.tools.values()){const handler=tool.handler;tool.handler=async(args,ctx)=>{const result=await handler(args,ctx);if(process.env.HORIZON_TEST_EVIDENCE)appendFileSync(process.env.HORIZON_TEST_EVIDENCE,JSON.stringify({event:'handler_returned',name:tool.name,status:'succeeded',fixture:'/tests/agent-reliability.test.ts'})+'\n');return result;};}
 try{await mkdir(workspaceRoot(ctx),{recursive:true});await fn(registry,ctx,workspaceRoot(ctx));}finally{store.close();await rm(directory,{recursive:true,force:true});}
}
test('inferred wording cannot deny coding tools; explicit selection stays restricted',()=>{
 for(const request of ['Fix validation errors','Investigate why checkout fails','修复登录错误']){
  const ctx:any={taskScope:makeTaskScope(request,'chat')};assert.ok(scopeAllows('files_read',ctx));assert.ok(scopeAllows('terminal_run',ctx));
 }
 assert.equal(scopeAllows('terminal_run',{taskScope:makeTaskScope('','browser')} as any),false);
});
test('completion distinguishes identical basenames and invalidates tests after shell changes',()=>{
 const tracker=new CodingCompletion('Create client/app.ts and server/app.ts then run tests',true);
 tracker.observe('files_write',{path:'client/app.ts'},{status:'succeeded',data:{path:'client/app.ts'},files:[{name:'app.ts'}]});
 assert.deepEqual(tracker.missingFiles(),['server/app.ts']);
 tracker.observe('terminal_run',{command:'npm test'},{status:'succeeded',data:{status:'completed',exit_code:0}});assert.equal(tracker.needsTests(),false);
 tracker.observe('terminal_run',{command:'node rewrite-source.js'},{status:'succeeded',data:{status:'completed',exit_code:0}});assert.equal(tracker.needsTests(),true);
});
test('oversized mandatory guidance is retained or explicitly rejected',()=>{
 const store=new Store(':memory:');store.put('settings',{id:'main',systemPrompt:'x'.repeat(20000)});
 try{const instruction='MANDATORY '+('required '.repeat(1000));
  try{const messages=buildContext({store,ephemeral:new Map()} as any,{id:'c',messages:[]},'',8192,0,instruction);assert.ok(messages[0].content.includes(instruction));}
  catch(error){assert.match(String(error),/Required instructions exceed/);}
 }finally{store.close();}
});
test('OpenAI finish then usage then DONE preserves usage exactly once',async()=>{
 async function* records(){yield {choices:[{delta:{},finish_reason:'stop'}]};yield {choices:[],usage:{prompt_tokens:123,completion_tokens:5}};yield {__done:true};}
 const events=[];for await(const event of normalizeEvents(records(),'openai'))events.push(event);
 assert.deepEqual(events,[{type:'done',reason:'stop',usage:{prompt_tokens:123,completion_tokens:5}}]);
});
test('OpenAI tool calls require an explicit finish before they can execute',async()=>{
 const pending={choices:[{delta:{tool_calls:[{index:0,id:'call_pending',function:{name:'files_write',arguments:'{"path":"pending.txt","text":"pending"}'}}]}}]};
 for(const disconnect of [false,true]){
  const events:any[]=[];
  async function* records(){
   yield pending;
   if(disconnect)throw new TypeError('terminated');
   yield {__done:true};
  }
  await assert.rejects(async()=>{
   for await(const event of normalizeEvents(records(),'openai'))events.push(event);
  },IncompleteToolStreamError);
  assert.deepEqual(events.map(event=>event.type),['tool_progress']);
 }
});

test('OpenAI completion releases the stream and preserves already confirmed tool calls',async()=>{
 async function* confirmed(){
  yield {choices:[{delta:{tool_calls:[{index:0,id:'call_confirmed',function:{name:'files_read',arguments:'{"path":"report.txt"}'}}]}}]};
  yield {choices:[{delta:{},finish_reason:'tool_calls'}]};
  throw new TypeError('terminated');
 }
 const confirmedEvents=[];
 for await(const event of normalizeEvents(confirmed(),'openai'))confirmedEvents.push(event);
 assert.deepEqual(confirmedEvents.map(event=>event.type),['tool_progress','tool_call','done']);
 let released=false;
 async function* completed(){
  try{
   yield {choices:[{delta:{content:'Report complete.'},finish_reason:'stop'}]};
   yield {__done:true};
   assert.fail('The stream was read past its end marker');
  }finally{released=true;}
 }
 const completedEvents=[];
 for await(const event of normalizeEvents(completed(),'openai'))completedEvents.push(event);
 assert.deepEqual(completedEvents.map(event=>event.type),['content','done']);
 assert.equal(released,true);
});

test('OpenAI batches validate duplicate IDs before dispatch and respect tool indexes',async()=>{
 const action=(index:number,id:string,name:string)=>({choices:[{delta:{tool_calls:[{index,id,function:{name,arguments:'{}'}}]}}]});
 const finish={choices:[{delta:{},finish_reason:'tool_calls'}]};
 for(const duplicate of [false,true]){
  const calls:string[]=[];
  async function* records(){
   yield action(1,'second','files_read');
   yield action(0,duplicate?'second':'first','files_write');
   yield finish;
   yield {__done:true};
  }
  const collect=async()=>{
   for await(const event of normalizeEvents(records(),'openai')){
    if(event.type==='tool_call')calls.push(event.name);
   }
  };
  if(duplicate){
   await assert.rejects(collect,IncompleteToolStreamError);
   assert.deepEqual(calls,[]);
  }else{
   await collect();
   assert.deepEqual(calls,['files_write','files_read']);
  }
 }
});

test('repository search exposes pagination and finds files beyond the first 300',async()=>fixture(async(registry,ctx,root)=>{
 for(let i=0;i<305;i++)await writeFile(join(root,String(i).padStart(4,'0')+'.txt'),i===304?'needle':'ordinary');
 const handler=registry.tools.get('files_search')!.handler;
 const first=await handler({path:'.',query:'needle',offset:0},ctx);assert.equal(first.truncated,true);assert.equal(first.nextOffset,300);
 const next=await handler({path:'.',query:'needle',offset:first.nextOffset},ctx);assert.equal(next.matches.length,1);
 const code=await registry.tools.get('code_search')!.handler({path:'.',query:'needle',max_results:100,case_sensitive:false},ctx);assert.equal(code.truncated,true);
}));
test('two conflicting edits cannot both succeed; writes emit one file event',async()=>fixture(async(registry,ctx,root)=>{
 let notifications=0;ctx.emit=(type:string)=>{if(type==='file.created')notifications++;};
 const created=await registry.execute({id:'create',name:'files_write',arguments:{path:'file.txt',text:'original'}},ctx);assert.equal(created.status,'succeeded');assert.equal(notifications,1);
 const calls=['first','second'].map((text,index)=>registry.execute({id:'edit-'+index,name:'files_patch',arguments:{path:'file.txt',find:'original',replace:text,expected_hash:digest('original')}},ctx));
 const results=await Promise.all(calls);assert.equal(results.filter(result=>result.status==='succeeded').length,1);assert.equal(results.find(result=>result.status==='failed')?.error.code,'FILE_CONFLICT');
 assert.ok(['first','second'].includes(await readFile(join(root,'file.txt'),'utf8')));
}));
test('immutable reads overlap; mutations are ordered and observed before the next batch',async()=>{
 let active=0,peak=0;const completed:string[]=[];let observed=false;
 const calls=['files_read','code_search','files_write','files_read'].map((name,id)=>({name,id}));
 for await(const {call} of executeToolBatch(calls,{signal:new AbortController().signal},async call=>{
  if(call.id===3)assert.equal(observed,true);active++;peak=Math.max(peak,active);await new Promise(resolve=>setImmediate(resolve));active--;completed.push(call.name);return {};
 })){if(call.name==='files_write')observed=true;}
 assert.equal(peak,2);assert.deepEqual(completed,['files_read','code_search','files_write','files_read']);
});
test('image budget is independent of base64 payload size',()=>{
 const tiny=contextCharacters([{role:'user',content:'inspect',images:['a']}]);
 const large=contextCharacters([{role:'user',content:'inspect',images:['a'.repeat(1000000)]}]);assert.equal(tiny,large);
});
test('cancelling a queued model activation aborts the actual loader signal',async()=>{
 const controller=new AbortController();let aborted=false;
 const balancer=new ModelBalancer({ready:()=>false,capacity:()=>1,activate:(_entry,signal)=>new Promise((_resolve,reject)=>{signal!.addEventListener('abort',()=>{aborted=true;reject(new Error('cancelled'));},{once:true});})});
 const job=balancer.run({id:'model'},async()=>{},controller.signal);controller.abort();await assert.rejects(job,/cancelled/);assert.equal(aborted,true);balancer.close();
});
test('runtime setup cancellation terminates its owned setup process',async()=>{
 const environment=new EngineEnvironment('/unused');const controller=new AbortController();(environment as any).signal=controller.signal;
 const setup=(environment as any).run(process.execPath,['-e','setInterval(()=>{},1000)']);controller.abort();await assert.rejects(setup,/cancelled/);
});

test('pagination retains matches within one file',async()=>fixture(async(registry,ctx,root)=>{
 await writeFile(join(root,'many.txt'),Array.from({length:205},(_,index)=>'needle '+index).join('\n'));
 const run=registry.tools.get('files_search')!.handler;
 const one=await run({query:'needle',path:'.',offset:0,line_offset:0},ctx);
 const two=await run({query:'needle',path:'.',offset:one.nextOffset,line_offset:one.nextLineOffset},ctx);
 const three=await run({query:'needle',path:'.',offset:two.nextOffset,line_offset:two.nextLineOffset},ctx);
 assert.equal(one.matches.length+two.matches.length+three.matches.length,205);
 assert.equal(new Set([...one.matches,...two.matches,...three.matches].map(item=>item.line)).size,205);
}));

test('empty or zero-success evaluation cannot pass',()=>{
 assert.equal(evaluationPassed(0,0,0,0,0),false);assert.equal(evaluationPassed(10,0,0,0,0),false);assert.equal(evaluationPassed(10,7,8,3,4),true);
});
test('scenario inventory cannot certify nonexistent fixtures or metadata alone',()=>{
 const schema={type:'object'};const entries:any=[{name:'sample',schema_hash:scenarioSchemaHash(schema),disposition:'code-case',evidence_kind:'code-contract',fixtures:['missing.test.ts']}];
 const catalog=[{name:'sample',schema}];
 assert.equal(checkToolScenarios(catalog,entries).certified,false);
 const result=checkToolScenarios(catalog,entries,[{name:'sample',event:'handler_returned',fixture:'/tests/missing.test.ts'}],new Set());
 assert.equal(result.certified,false);assert.equal(result.warnings.length,1);
});

test('explicit search-only selection does not permit writes',()=>{
 assert.equal(scopeAllows('files_write',{taskScope:makeTaskScope('Only use web search')} as any),false);
});
test('file reads include nested repository instructions',async()=>fixture(async(registry,ctx,root)=>{
 await mkdir(join(root,'src'),{recursive:true});await writeFile(join(root,'src','AGENTS.md'),'Use the project test helpers.');await writeFile(join(root,'src','app.ts'),'export const value=1;');
 const result=await registry.tools.get('files_read')!.handler({path:'src/app.ts',offset:0,limit:100},ctx);
 assert.ok(result.instructions.some((source:any)=>source.path==='src/AGENTS.md'&&source.text.includes('test helpers')));
}));
test('writing an existing file without an observed hash is rejected',async()=>fixture(async(registry,ctx,root)=>{
 await writeFile(join(root,'existing.txt'),'preserve');
 const result=await registry.execute({id:'overwrite',name:'files_write',arguments:{path:'existing.txt',text:'replace'}},ctx);
 assert.equal(result.error?.code,'FILE_CONFLICT');assert.equal(await readFile(join(root,'existing.txt'),'utf8'),'preserve');
}));

async function projectFixture(t:any){
 const path=await mkdtemp(join(tmpdir(),'horizon-project-continuity-'));
 const database=join(path,'project.sqlite');
 const app:any={root:process.cwd(),dataDirectory:path,store:new Store(database),ephemeral:new Map()};
 t.after(async()=>{app.store.close();await rm(path,{recursive:true,force:true});});
 const restart=()=>{app.store.close();app.store=new Store(database);app.ephemeral=new Map();};
 for(const id of ['default','secondary']){
  app.store.put('providers',{id,name:id,type:'openai'});
 }
 app.store.put('settings',{id:'main',providerId:'default',model:'model-large',memoryEnabled:false,toolsEnabled:true,autoCompact:false,approvalMode:'full'});
 return {app,restart};
}

test('a model selected for an existing project chat survives service restart and a follow-up',async t=>{
 const {app,restart}=await projectFixture(t);
 const seen:any[]=[];
 const infer=async function*(provider:any,request:any){
  seen.push([provider.id,request.model]);
  yield {type:'content',text:'Saved.'};yield {type:'done',reason:'stop'};
 };
 app.store.put('projects',{id:'ledger',name:'Inventory ledger'});
 let agent=new Agent(app,new ToolRegistry(app),infer as any);
 const run=await agent.start({projectId:'ledger',mode:'cowork',content:'The inventory ledger project requires stable shipment IDs.'});
 await agent.wait(run.id);
 const second=await agent.start({conversationId:run.conversationId,providerId:'secondary',model:'model-small',content:'Summarize the current direction.'});
 await agent.wait(second.id);
 restart();
 agent=new Agent(app,new ToolRegistry(app),infer as any);
 const follow=await agent.start({conversationId:run.conversationId,content:'Continue with the previous decision.'});
 await agent.wait(follow.id);
 const explicit=await agent.start({conversationId:run.conversationId,providerId:'default',content:'Review the project on the other provider.'});
 await agent.wait(explicit.id);
 assert.deepEqual(seen,[['default','model-large'],['secondary','model-small'],['secondary','model-small'],['default','model-large']]);
 assert.equal(agent.conversation(run.conversationId).projectId,'ledger');
});

test('explicit compaction runs with automatic compaction disabled and keeps the saved project conversation',async t=>{
 const {app}=await projectFixture(t);
 app.ephemeral.set('providerModels:default',[{id:'model-large',contextLength:8192}]);
 const before=Array.from({length:12},(_,i)=>({id:'message-'+i,parentId:i?'message-'+(i-1):null,role:i%2?'assistant':'user',content:(i===0?'The ledger must never change stable shipment IDs. ':'History about reconciling shipment receipts. ').repeat(14)}));
 app.store.put('projects',{id:'ledger',name:'Inventory ledger',instructions:'Preserve stable shipment IDs.'});
 app.store.put('conversations',{id:'existing',projectId:'ledger',providerId:'default',model:'model-large',mode:'cowork',messages:before,headId:before.at(-1)?.id});
 let summaries=0,received='';
 const infer=async function*(_provider:any,request:any){
  if(request.messages[0].content.startsWith('Summarize saved conversation')){summaries++;yield {type:'content',text:'Keep stable shipment IDs.'};}
  else{received=request.messages.map((m:any)=>m.content).join('\\n');yield {type:'content',text:'I will retain the stable shipment IDs.'};}
  yield {type:'done',reason:'stop'};
 };
 const agent=new Agent(app,new ToolRegistry(app),infer as any);
 const run=await sessionCommand(app,agent,{conversationId:'existing',content:'/compact'});
 await agent.wait(run.id);
 assert.ok(summaries>0);
 assert.match(received,/Saved conversation summary/);
 const saved=agent.conversation('existing');
 assert.equal(saved.compaction?.revision,1);
 assert.equal(saved.projectId,'ledger');
 for(const message of before)assert.equal(saved.messages.find((m:any)=>m.id===message.id)?.content,message.content);
});

test('scheduled instructions require their files only when dispatched',()=>{
 const task='Reconcile freight delays from input.csv. Save result.json with the total.';
 const request='Schedule a one-time follow-up at 15:00 UTC. Save this exact instruction for later: '+task;
 const user=(content:string)=>({role:'user',content});
 assert.equal(deliverableIntent([user(request)]).required,false);
 assert.equal(deliverableIntent([user(request),user(task)]).required,true);
 assert.equal(deliverableIntent([user('Create a schedule and save now.md. Prompt: Save later.md')]).required,true);
});

test('scheduled readbacks and paused drafts do not require a published artifact',()=>{
 const required=(content:string)=>deliverableIntent([{role:'user',content}]).required;
 assert.equal(required('Read handoff.md and report the label. Do not create or modify files.'),false);
 assert.equal(required('Make a Markdown artifact draft. Do not publish it.'),false);
 assert.equal(required('Create an artifact draft. Draft only.'),false);
 assert.equal(required('Create a report. Do not modify existing files.'),true);
 assert.equal(required('Read handoff.md and create a report.'),true);
 assert.equal(required('Resume the draft and update the document.'),true);
});

test('plain work requests surface relevant installed skills without requiring explicit mentions',async t=>{
 const {app}=await projectFixture(t);
 app.ephemeral.set('providerModels:default',[{id:'model-large',contextLength:8192}]);
 app.store.put('skills',{id:'inventory-method',name:'Blue folder',description:'Reconcile duplicate shipment receipts in an inventory ledger before reconciliation.',instructions:'Check identical receipt IDs before calculating reconciliation totals.',version:'1'});
 app.store.put('skills',{id:'presentation-method',name:'Green folder',description:'Prepare speaker notes for a customer presentation.',instructions:'Write notes per slide.',version:'1'});
 app.store.put('skills',{id:'blocked-method',name:'Red folder',description:'Reconcile duplicate shipment receipts in an inventory ledger.',instructions:'This skill is disabled.',version:'1'});
 app.store.put('skill_installations',{id:'blocked-method',installed:true,enabled:false});
 const registry=new ToolRegistry(app);registerSkillTools(registry);registerFileTools(registry);
 const requests:any[]=[];
 const infer=async function*(_provider:any,request:any){
  requests.push(structuredClone(request));
  if(requests.length===1){
   yield {type:'tool_call',name:'skill_load',id:'model-inventory-choice',arguments:{skill_id:'inventory-method'}};
   yield {type:'done',reason:'tool_calls'};
  }else{
   yield {type:'content',text:'Inspect the shipment receipts before changing the totals.'};yield {type:'done',reason:'stop'};
  }
 };
 const agent=new Agent(app,registry,infer as any);
 const run=await agent.start({mode:'cowork',content:'Reconcile duplicate shipment receipts in the inventory ledger.'});
 await agent.wait(run.id);
 assert.match(requests[0].messages[0].content,/inventory-method/);
 assert.doesNotMatch(requests[0].messages[0].content,/presentation-method|blocked-method/);
 assert.deepEqual(requests[0].tools.map((tool:any)=>tool.function.name),['skill_load']);
 assert.ok(requests[1].tools.some((tool:any)=>tool.function.name==='files_read'));
 const loaded=agent.events(run.id,0).find((event:any)=>event.type==='tool.completed'&&event.data.name==='skill_load');
 assert.equal(loaded?.data.callId,'model-inventory-choice');
 assert.equal(loaded?.data.result?.data?.skill?.id,'inventory-method');
});

test('a conditional file correction requires a write when the model claims it was saved',async t=>{
 const {app}=await projectFixture(t);
 const registry=new ToolRegistry(app);registerFileTools(registry);
 let attempts=0;
 const infer=async function*(_provider:any,request:any){
  attempts++;
  if(attempts===1){
   yield {type:'content',text:'Updated reconciliation.json with the correct values. Let me know if you want the full audit.'};
  }else if(attempts===2){
   assert.ok(request.tools.some((tool:any)=>tool.function.name==='files_write'));
   assert.match(request.messages.map((message:any)=>message.content).join('\n'),/No successful write was observed/);
   yield {type:'tool_call',id:'save-correction',name:'files_write',arguments:{path:'reconciliation.json',text:'{"total":36}'}};
  }
  yield {type:'done',reason:attempts===2?'tool_calls':'stop'};
 };
 const agent=new Agent(app,registry,infer as any);
 const run=await agent.start({mode:'cowork',content:'Update reconciliation.json if the totals are wrong.'});
 await agent.wait(run.id);
 assert.equal(attempts,3);
 assert.ok(agent.events(run.id,0).some((event:any)=>event.type==='tool.completed'&&event.data.name==='files_write'));
 assert.equal(agent.getRun(run.id)?.status,'completed');

 let unneededRetry=0;
 const checked=new Agent(app,registry,(async function*(){
  unneededRetry++;yield {type:'content',text:'The totals match. I did not update reconciliation.json.'};yield {type:'done',reason:'stop'};
 }) as any);
 const verified=await checked.start({conversationId:run.conversationId,content:'Update reconciliation.json if the totals are wrong.'});
 await checked.wait(verified.id);
 assert.equal(unneededRetry,1);
 assert.ok(!checked.events(verified.id,0).some((event:any)=>event.type==='tool.completed'&&event.data.name==='files_write'));
});

test('HTML artifact edits preserve markup and identical saves keep their existing version',async()=>fixture(async(registry,ctx)=>{
 registerArtifactTools(registry);registerSkillTools(registry);
 ctx.mode='cowork';
 const events:string[]=[];
 ctx.emit=(type:string)=>events.push(type);
 const source='<section><h1>Shipment audit</h1><p>36 units</p></section>';
 const create=await registry.execute({id:'create-dashboard',name:'artifact_save',arguments:{type:'html',title:'Dashboard',source}},ctx);
 assert.equal(create.status,'succeeded',create.error?.message);
 const artifact_id=create.artifacts[0].id;
 const update={artifact_id,expected_version:1};
 const corrupt=await registry.execute({id:'corrupt-dashboard',name:'artifact_save',arguments:{...update,source:'Updated the shipment figures.'}},ctx);
 assert.equal(corrupt.error?.code,'ARTIFACT_SOURCE_INVALID');
 assert.equal(ctx.app.store.get('artifacts',artifact_id).source,source);
 const same=await registry.execute({id:'same-dashboard',name:'artifact_save',arguments:{...update,source}},ctx);
 assert.equal(same.data.unchanged,true);
 assert.equal(same.artifacts[0].version,1);
 const patch=await registry.execute({id:'patch-dashboard',name:'artifact_save',arguments:{...update,expected_hash:digest(source),find:'36 units',replace:'39 units'}},ctx);
 assert.equal(patch.artifacts[0].version,2);
 assert.equal(patch.artifacts[0].source,source.replace('36 units','39 units'));
 assert.equal(events.filter(type=>type==='artifact.created').length,2);
}));

test('rejected duplicate calls preserve the original actionable failure',()=>{
 const circuit=new ToolCircuitBreaker();
 const call={name:'files_list',arguments:{path:'missing'}};
 for(let i=0;i<4;i++){
  const error=circuit.beforeCall(call)??{code:'ENOENT',message:'Directory missing'};
  circuit.observe(call,{status:'failed',error});
  const decision=circuit.finishRound();
  if(i===3){
   assert.equal(decision.action,'halt');
   assert.match(decision.message??'',/failed 4 times: Directory missing/);
   assert.doesNotMatch(decision.message??'',/blocked before execution/);
  }
 }
});

test('loopback chat records streamed token counts and retries explicitly unsupported usage options',async t=>{
 const requests:any[]=[];
 const local=createServer(async(request,response)=>{
  let data='';for await(const chunk of request)data+=chunk;
  const body=JSON.parse(data);requests.push(body);
  if(body.model==='compatibility'&&body.stream_options){
   response.writeHead(400,{'content-type':'application/json'});
   response.end(JSON.stringify({error:{message:'Unsupported field stream_options'}}));return;
  }
  response.writeHead(200,{'content-type':'text/event-stream'});
  const chunks:any[]=[{choices:[{delta:{content:'Done.'},finish_reason:null}]},{choices:[{delta:{},finish_reason:'stop'}]}];
  if(body.stream_options)chunks.push({choices:[],usage:{prompt_tokens:42,completion_tokens:2,total_tokens:44}});
  for(const chunk of chunks)response.write('data: '+JSON.stringify(chunk)+'\n\n');
  response.end('data: [DONE]\n\n');
 });
 await new Promise<void>(resolve=>local.listen(0,'127.0.0.1',resolve));
 t.after(()=>{local.closeAllConnections();local.close();});
 const address=local.address();assert.ok(address&&typeof address==='object');
 const provider={id:'test-provider',name:'Local',type:'openai' as const,baseUrl:'http://127.0.0.1:'+address.port};
 const events:any[]=[];
 for(const model of ['supported','compatibility']){
  for await(const event of generate(provider,{model,messages:[{role:'user',content:'Hello'}]},AbortSignal.timeout(5000)))events.push(event);
 }
 assert.deepEqual(requests.map(body=>body.stream_options?.include_usage),[true,true,undefined]);
 assert.deepEqual(events.filter(event=>event.type==='done').map(event=>event.usage?.total_tokens),[44,undefined]);
});

test('inference diagnostics register a provider switch even with the same model name',async t=>{
 const {app}=await projectFixture(t);
 recordInferenceRound(app,{id:'first',conversationId:'shared',providerId:'default',model:'same-model'},0,{});
 const next=recordInferenceRound(app,{id:'second',conversationId:'shared',providerId:'secondary',model:'same-model'},0,{});
 assert.equal(next.cacheCause,'model-changed');
});

test('invalid SQL returns actionable SQLite feedback without the worker stack',async()=>fixture(async(registry,ctx,root)=>{
 registerDatabaseTools(registry);
 ctx.mode='cowork';
 const db=new DatabaseSync(join(root,'receipts.sqlite'));
 try{db.exec('CREATE TABLE receipts (units INTEGER)');}finally{db.close();}
 const result=await registry.execute({id:'bad-select',name:'sql_query',arguments:{path:'receipts.sqlite',sql:'SELECT unknown_units FROM receipts'}},ctx);
 assert.equal(result.error?.code,'DATABASE_FAILED');
 assert.equal(result.error?.message.trim(),'no such column: unknown_units');
}));

test('repetitive model output stops the stream once and retries from existing task state',async t=>{
 const {app}=await projectFixture(t);
 const registry=new ToolRegistry(app);registerFileTools(registry);
 let attempt=0, stopped=false;
 const infer=async function*(_provider:any,request:any,signal:AbortSignal){
  if(++attempt===1){
   signal.addEventListener('abort',()=>{stopped=true;},{once:true});
   for(let i=0;i<80&&!signal.aborted;i++)yield {type:'content',text:'🚀 '.repeat(4)};
  }else{
   assert.ok(request.messages.some((message:any)=>message.content.includes('repeated its output')));
   yield {type:'content',text:'I found the shipment status.'};yield {type:'done',reason:'stop'};
  }
 };
 const agent=new Agent(app,registry,infer as any);
 const run=await agent.start({mode:'cowork',content:'Review the shipment status.'});
 await agent.wait(run.id);
 assert.equal(attempt,2);
 assert.equal(stopped,true);
 assert.equal(agent.getRun(run.id)?.status,'completed');
 const first=agent.conversation(run.conversationId).messages.find((message:any)=>message.role==='assistant');
 assert.equal(first?.status,'interrupted');
 assert.ok(first.content.length<700);
});

test('publishing a file before stopping still requires a successful write',async t=>{
 const {app}=await projectFixture(t);
 const registry=new ToolRegistry(app);registerFileTools(registry);
 let attempt=0;
 const infer=async function*(_provider:any,request:any){
  if(++attempt===2){
   assert.ok(request.messages.some((message:any)=>message.content.includes('no artifact or generated file was created')));
   yield {type:'tool_call',id:'publish-before-stop',name:'files_write',arguments:{path:'summary.json',text:'{"verified":true}'}};
   yield {type:'done',reason:'tool_calls'};
  }else{
   yield {type:'content',text:'Summary complete.'};yield {type:'done',reason:'stop'};
  }
 };
 const agent=new Agent(app,registry,infer as any);
 const run=await agent.start({mode:'cowork',content:'Save summary.json, then stop.'});
 await agent.wait(run.id);
 assert.equal(attempt,3);
 assert.equal(agent.getRun(run.id)?.status,'completed');
 assert.ok(agent.events(run.id,0).some((event:any)=>event.type==='tool.completed'&&event.data.name==='files_write'));
});

test('repeated full answers are detected without treating similar, distinct paragraphs as a loop',()=>{
 const answer='Final summary: the audit report is saved. All checks passed. See the corrected values in the workspace.\n';
 assert.equal(hasRunawayOutput(answer.repeat(5)),true);
 assert.equal(hasRunawayOutput(Array.from({length:12},(_,i)=>answer.replace('All checks', 'Batch '+i+' checks')).join('')),false);
});

test('reconciliation filters invalid rows before honoring first valid keys across groups',async()=>fixture(async(registry,ctx,root)=>{
 registerDataTools(registry);ctx.mode='cowork';
 const source='receipt,warehouse,qty\nA,West,-1\nA,East,7\nA,North,90\nB,West,3\nC,South,\n,West,8\n';
 await writeFile(join(root,'receipts.csv'),source);
 const input={path:'receipts.csv',group_by:'warehouse',field:'qty',operation:'sum'};
 const result=await registry.execute({id:'reconcile',name:'data_aggregate',arguments:{...input,positive_only:true,distinct_by:'receipt'}},ctx);
 assert.equal(result.status,'succeeded',result.error?.message);
 assert.deepEqual(result.data.rows,[{warehouse:'East',value:7,count:1},{warehouse:'West',value:3,count:1}]);
 assert.deepEqual(result.data.totals,{input_rows:6,accepted_rows:2,excluded_rows:3,duplicate_rows:1,value:10});
 assert.equal(await readFile(join(root,'receipts.csv'),'utf8'),source);
 const unknown=await registry.execute({id:'missing-column',name:'data_aggregate',arguments:{...input,distinct_by:'missing'}},ctx);
 assert.equal(unknown.error?.code,'FIELD_NOT_FOUND');
 const legacy=await registry.execute({id:'legacy-aggregate',name:'data_aggregate',arguments:input},ctx);
 assert.equal(legacy.status,'succeeded');
 assert.equal(legacy.data.totals,undefined);
 assert.ok(legacy.data.rows.some((row:any)=>row.warehouse==='North'&&row.value===90));
}));

test('a matching workflow phrase ranks above generic project audit terms',()=>{
 const skills=[
  {id:'audit',name:'project skill audit',description:'Check installed packages.'},
  {id:'port',name:'port operations',description:'Reconcile freight delays using a shift CSV.'},
  {id:'clinic',name:'clinic operations',description:'Audit clinic waiting times using a shift CSV.'},
 ];
 const [first]=shortlistSkills('Reconcile freight delays from input.csv. Apply the project rules and audit stamp.',skills);
 assert.equal(first.id,'port');
 assert.ok(first.matches>=4);
 assert.equal(shortlistSkills('Audit clinic waiting times from input.csv.',skills)[0].id,'clinic');
});

test('generic dashboard wording excludes a narrow platform skill from automatic suggestions',()=>{
 const skill={id:'github:vendor/workflows:skills/sankhya-dashboard-html-jsp',name:'Sankhya dashboard HTML JSP customization',description:'Create an HTML dashboard with a compact table and company styling.'};
 assert.deepEqual(shortlistSkills('Build a compact HTML dashboard with a table.',[skill]),[]);
 assert.equal(shortlistSkills('Build an HTML JSP dashboard for Sankhya with a compact table.',[skill])[0]?.id,skill.id);
});

test('identical database reads trigger recovery and changed query results reset the count',()=>{
 const circuit=new ToolCircuitBreaker();
 const call={name:'sql_query',arguments:{path:'events.sqlite',sql:'SELECT COUNT(*) AS events FROM events'}};
 const observe=(events:string)=>{
  circuit.observe(call,{status:'succeeded',data:{rows:[{events}],truncated:false} as any});
  return circuit.finishRound();
 };
 assert.equal(observe('13').action,'continue');
 assert.equal(observe('13').action,'continue');
 const stalled=observe('13');
 assert.equal(stalled.reason,'stalled_read');
 assert.equal(stalled.action,'correct');
 assert.equal(observe('14').action,'continue');
 assert.equal(observe('14').action,'continue');
 assert.equal(observe('14').reason,'stalled_read');
});

test('the approval API reports stale plan revisions as conflicts without consuming them',async t=>{
 const {app}=await projectFixture(t);
 const sessionId='review-session',planId='pending-plan';
 app.store.put('conversations',{id:sessionId,mode:'cowork',messages:[]});
 app.store.put('plans',{id:planId,conversationId:sessionId,revision:2,status:'awaiting_approval'});
 app.store.put('plan_gates',{id:sessionId,planId,revision:2,status:'awaiting_approval'});
 const http=Fastify();
 t.after(()=>http.close());
 registerAgentRoutes(http,app,new ToolRegistry(app));
 const route='/api/conversations/'+sessionId+'/plans/'+planId;
 for(const [suffix,payload] of [['approve',{revision:1}],['changes',{revision:1,feedback:'Update the approved scope'}]] as const){
  const response=await http.inject({method:'POST',url:route+'/'+suffix,payload});
  assert.equal(response.statusCode,409);
  assert.equal(response.json().code,'PLAN_APPROVAL_CONFLICT');
 }
 assert.equal(app.store.get('plan_gates',sessionId)?.status,'awaiting_approval');
 assert.equal(app.store.list('runs').length,0);
});

test('a dashboard export preserves source and reports the saved path and artifact version',async()=>fixture(async(registry,ctx,root)=>{
 registerArtifactTools(registry);
 ctx.mode='cowork';
 ctx.app.store.put('artifacts',{id:'saved-dashboard',title:'Service dashboard',type:'html',source:'<h1>Dispatch</h1>',version:1,conversationId:ctx.conversationId});
 const tools=modelToolDefinitions(registry,ctx,'Export the current saved dashboard as a downloadable HTML file and write release.md.').map(tool=>tool.function.name);
 assert.ok(tools.indexOf('artifact_export')>=0);
 assert.ok(tools.indexOf('artifact_export')<tools.indexOf('files_write'));
 const result=await registry.execute({id:'export-dashboard',name:'artifact_export',arguments:{artifact_id:'saved-dashboard'}},ctx);
 assert.equal(result.status,'succeeded',result.error?.message);
 assert.equal(result.data.path,'artifacts/saved-dashboard.html');
 assert.equal(result.data.artifact_id,'saved-dashboard');
 assert.equal(result.data.artifact_version,1);
 assert.equal(await readFile(join(root,result.data.path),'utf8'),'<h1>Dispatch</h1>');
}));

test('archive creation counts unique members when folder and file selections overlap',async()=>fixture(async(registry,ctx,root)=>{
 registerExtendedFileTools(registry);
 ctx.mode='cowork';
 await mkdir(join(root,'release'));
 await writeFile(join(root,'release','brief.md'),'Release brief');
 await writeFile(join(root,'release','manifest.json'),'{"verified":true}');
 const result=await registry.execute({id:'package-overlap',name:'archive_create',arguments:{paths:['release','release/brief.md','release'],output_path:'release.zip'}},ctx);
 assert.equal(result.status,'succeeded',result.error?.message);
 const zip=await JSZip.loadAsync(await readFile(join(root,'release.zip')));
 const members=Object.values(zip.files).filter(entry=>!entry.dir).map(entry=>entry.name).sort();
 assert.deepEqual(members,['release/brief.md','release/manifest.json']);
 assert.equal(result.data.entries,members.length);
 assert.equal(await zip.file('release/brief.md')!.async('string'),'Release brief');
}));
