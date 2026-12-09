import {randomUUID} from 'node:crypto';
import type {generate,GenerateRequest,Provider} from '../providers/adapter.ts';
import {AbstractAgent} from '@ag-ui/client';
import {EventType,type BaseEvent,type CustomEvent,type RunAgentInput,type RunErrorEvent} from '@ag-ui/core';
import {BuiltInAgent,CopilotRuntime,InMemoryAgentRunner,resolveAgents} from '@copilotkit/runtime/v2';
import {Observable,lastValueFrom} from 'rxjs';

type Outcome={status:string};
type Dispatch=()=>Promise<Outcome>;

class HorizonAgent extends AbstractAgent {
 constructor(private readonly dispatches:Map<string,Dispatch>){
  super({agentId:'horizon',description:'Horizon’s scoped local and connected tools'});
 }

 clone(){
  return new HorizonAgent(this.dispatches) as this;
 }

 run(input:RunAgentInput):Observable<BaseEvent>{
  return new Observable(subscriber=>{
   const {threadId,runId}=input;
   const dispatch=this.dispatches.get(runId);
   if(!dispatch){
    subscriber.next({type:EventType.RUN_ERROR,message:'Unknown Horizon run'});
    subscriber.complete();
    return;
   }
   subscriber.next({type:EventType.RUN_STARTED,threadId,runId});
   void dispatch().then(outcome=>{
    if(outcome.status==='failed'){
     subscriber.next({type:EventType.RUN_ERROR,message:'Horizon run failed'});
    }else{
     subscriber.next({type:EventType.RUN_FINISHED,threadId,runId});
    }
    subscriber.complete();
   },error=>subscriber.error(error));
  });
 }
}

/** CopilotKit schedules the run. Horizon remains the owner of saved data and permissions. */
export class HorizonCopilotRuntime {
 private readonly dispatches=new Map<string,Dispatch>();
 private readonly runtime=new CopilotRuntime({
  agents:{horizon:new HorizonAgent(this.dispatches)},
  runner:new InMemoryAgentRunner(),
 });

 async run(runId:string,execute:Dispatch){
  let invoked=false;
  this.dispatches.set(runId,()=>{invoked=true;return execute();});
  try {
   const agents=await resolveAgents(this.runtime.agents);
   const agent=agents.horizon.clone();
   // The durable conversation and its private contents stay in Horizon.
   const input:RunAgentInput={threadId:runId,runId,state:{},messages:[],tools:[],context:[],forwardedProps:{}};
   await lastValueFrom(this.runtime.runner.run({threadId:runId,agent,input}),{defaultValue:undefined});
   if(!invoked)throw new Error('CopilotKit did not start the Horizon run');
  }finally{
   this.dispatches.delete(runId);
  }
 }
}

/** Stream a policy-selected model round through CopilotKit without changing provider-native messages. */
export async function* streamCopilotModel(
 infer:typeof generate,provider:Provider,request:GenerateRequest,signal:AbortSignal,
):AsyncGenerator<any>{
 const runId=randomUUID();
 const controller=new AbortController();
 const tools=(request.tools??[]).map(({function:tool})=>({
  name:tool.name,description:tool.description??'',parameters:tool.parameters,
 }));
 const input:RunAgentInput={threadId:runId,runId,messages:[],tools,state:{},context:[],forwardedProps:{}};
 const pending:any[]=[];
 let wake:(()=>void)|undefined;
 let complete=false;
 let failure:unknown;
 const notify=()=>{wake?.();wake=undefined;};
 const agent=new BuiltInAgent({
  type:'custom',
  async *factory({input,abortSignal}){
   const selected=input.tools.map(tool=>({type:'function',function:tool}));
   try{
    for await(const event of infer(provider,{...request,tools:selected},
     AbortSignal.any([signal,abortSignal,controller.signal]))){
     yield {type:EventType.CUSTOM,name:'horizon.provider.event',value:event};
    }
   }catch(error){
    failure=error;
    throw error;
   }
  },
 });
 const subscription=agent.run(input).subscribe({
  next(event){
   if(signal.aborted||controller.signal.aborted)return;
   if(event.type===EventType.CUSTOM){
    const item=event as CustomEvent;
    if(item.name==='horizon.provider.event')pending.push(item.value);
   }else if(event.type===EventType.RUN_ERROR){
    failure??=new Error((event as RunErrorEvent).message);
   }
   notify();
  },
  error(error){failure??=error;complete=true;notify();},
  complete(){complete=true;notify();},
 });
 const onAbort=()=>{
  controller.abort();
  failure??=signal.reason instanceof Error?signal.reason:new DOMException('Run cancelled','AbortError');
  complete=true;
  pending.length=0;
  subscription.unsubscribe();
  notify();
 };
 if(signal.aborted){onAbort();}
 else{signal.addEventListener('abort',onAbort,{once:true});}
 try{
  while(!complete||pending.length){
   while(pending.length){
    if(signal.aborted)break;
    yield pending.shift();
   }
   if(signal.aborted)break;
   if(!complete)await new Promise<void>(resolve=>{wake=resolve;});
  }
  if(failure!==undefined)throw failure;
 }finally{
  signal.removeEventListener('abort',onAbort);
  controller.abort();
  subscription.unsubscribe();
 }
}
