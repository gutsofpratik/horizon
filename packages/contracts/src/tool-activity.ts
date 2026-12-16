export const toolActivityEvents=['tool.preparing','tool.started','tool.completed','tool.failed'];

/** Use the host clock so reconnecting or replaying a tool never restarts its timer. */
export function toolActivityPatch(event:{type:string;data:any;timestamp?:number},runId:string){
 const {data,timestamp}=event;
 return {
  ...data,runId,
  ...(event.type==='tool.preparing'?{phase:'preparing',preparedAt:timestamp}:{}),
  ...(event.type==='tool.started'?{phase:'running',startedAt:timestamp}:{}),
  ...(event.type==='tool.completed'||event.type==='tool.failed'?{phase:'finished',finishedAt:timestamp}:{}),
 };
}

export function mergeToolActivity(previous:any,patch:any){
 return {
  ...previous,...patch,
  preparedAt:previous?.preparedAt??patch.preparedAt,
  startedAt:previous?.startedAt??patch.startedAt,
 };
}

export function collectToolActivities(events:{type:string;data:any;timestamp?:number}[],runId:string){
 const calls=new Map<string,any>();
 for(const event of events){
  if(!toolActivityEvents.includes(event.type))continue;
  const patch=toolActivityPatch(event,runId);
  calls.set(patch.callId,mergeToolActivity(calls.get(patch.callId),patch));
 }
 return [...calls.values()];
}
