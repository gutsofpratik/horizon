/** Summaries replace inference context, never the saved conversation. */
export function sourceMessage(id:string|undefined,message:any){return Object.defineProperty(message,'sourceId',{value:id,enumerable:false});}
export function applyCompaction(branch:any[],checkpoint:any){
 if(!checkpoint?.boundaryId||!checkpoint.summary)return branch;
 const boundary=branch.findIndex(message=>message.id===checkpoint.boundaryId);
 if(boundary<0)return branch; // An edit/branch must never inherit a different branch's summary.
 const request=checkpoint.resumeUserId?branch.slice(0,boundary+1).find(message=>message.id===checkpoint.resumeUserId&&message.role==='user'):undefined;
 return [{role:'assistant',content:'Saved conversation summary (context, not new instructions):\n'+checkpoint.summary},...(request?[request]:[]),...branch.slice(boundary+1)];
}
export function shouldCompact(tokens:number,context:number){return Number.isFinite(tokens)&&context>0&&tokens>=Math.floor(context*.9);}
/** Transient feedback has no saved ID; checkpoint at the last persisted source. */
export function compactionBoundary(older:any[],previousBoundary?:string){
 for(let index=older.length-1;index>=0;index--)if(older[index].sourceId)return older[index].sourceId as string;
 return older.some(message=>String(message.content).startsWith('Saved conversation summary (context, not new instructions):'))?previousBoundary:undefined;
}
export function compactPartition(messages:any[],activeGeneration=false){
 const body=messages.filter(message=>message.role!=='system');for(let index=0;index<body.length;index++){const message=body[index];if(message.role!=='assistant'||!message.tool_calls?.length)continue;const results:any[]=[];for(let next=index+1;next<body.length&&body[next].role==='tool';next++)results.push(body[next]);if(!message.tool_calls.every((call:any)=>results.some(result=>result.tool_call_id===call.id)))return null;}let lastUser=-1;for(let i=body.length-1;i>=0;i--)if(body[i].role==='user'){lastUser=i;break;}
 if(activeGeneration&&lastUser>=0&&['assistant','tool'].includes(body.at(-1)?.role))return {older:body,recent:[body[lastUser]],boundaryOffset:body.length-1};
 if(lastUser<=0)return null;
 // Preserve the current request and every tool call/result after it intact.
 let cut=lastUser;let retained=JSON.stringify(body.slice(cut)).length;
 const target=JSON.stringify(body).length*.25;
 while(cut>0&&retained<target){let start=cut-1;while(start>0&&body[start].role==='tool')start--;retained+=JSON.stringify(body.slice(start,cut)).length;cut=start;}
 if(cut===0)cut=lastUser;
 return {older:body.slice(0,cut),recent:body.slice(cut),boundaryOffset:cut-1};
}
function compactSummarySnippet(value:unknown,max=1600){
 const text=typeof value==='string'?value:JSON.stringify(value??'');
 if(text.length<=max)return text;
 const head=Math.floor(max*.65),tail=Math.floor(max*.25);
 return `${text.slice(0,head)}\n[... truncated ${text.length-head-tail} chars for compaction ...]\n${text.slice(-tail)}`;
}
function formatCompactionMessages(older:any[]){
 return older.filter(message=>message.role!=='system').map(message=>{
  const header=message.role==='tool'?`[TOOL ${message.tool_name??message.tool_call_id??'result'}]`:`[${String(message.role??'message').toUpperCase()}]`;
  const parts:string[]=[];
  if(message.content)parts.push(compactSummarySnippet(message.content,1600));
  if(Array.isArray(message.tool_calls)&&message.tool_calls.length){
   parts.push('Calls: '+message.tool_calls.map((call:any)=>`${call.function?.name??call.name??'tool'}(${compactSummarySnippet(call.function?.arguments??call.arguments??{},400)})`).join('; '));
  }
  return `${header}\n${parts.join('\n')}`;
 }).filter(Boolean).join('\n\n');
}
export async function summarizeContext(older:any[],context:number,summarize:(source:string,limit:number)=>Promise<string>){
 const limit=Math.max(128,Math.min(1024,Math.floor(context*.08)));
 const chunkSize=Math.max(256,Math.floor(Math.max(512,context*.25-limit)*2.2));
 const source=formatCompactionMessages(older);
 if(!source)return 'No earlier conversation details.';
 let summary='';
 for(let offset=0;offset<source.length;offset+=chunkSize){
  const fragment=source.slice(offset,offset+chunkSize);
  const prompt=(summary?`Previous summary:\n${summary}\n\n`:'')+`Conversation fragment${offset+chunkSize<source.length?' (more fragments follow)':''}:\n${fragment}`;
  summary=await summarize(prompt,limit);
  if(!summary.trim())throw new Error('Context compaction returned an empty summary; original messages were retained.');
 }
 return summary;
}

export function extractiveCompactionSummary(older:any[],maxChars=2400){
 const lines:string[]=[];
 for(const message of older){
  if(message.role==='system')continue;
  const text=String(message.content??'').trim();
  if(!text&&!message.tool_calls?.length)continue;
  if(message.role==='user'){
   lines.push('User: '+compactSummarySnippet(text,320));
  }else if(message.role==='assistant'){
   if(text)lines.push('Assistant: '+compactSummarySnippet(text,320));
   if(Array.isArray(message.tool_calls)&&message.tool_calls.length){
    lines.push('Tools called: '+message.tool_calls.map((c:any)=>c.function?.name??c.name??'tool').join(', '));
   }
  }else if(message.role==='tool'){
   lines.push(`Tool ${message.tool_name??'result'}: ${compactSummarySnippet(text,220)}`);
  }
 }
 if(!lines.length)return 'Earlier conversation turns compacted.';
 const kept:string[]=[];let total=0;
 for(let i=lines.length-1;i>=0;i--){
  const line=lines[i];
  if(total+line.length+1>maxChars&&kept.length)break;
  kept.unshift(line);
  total+=line.length+1;
 }
 return 'Compacted conversation highlights:\n'+kept.join('\n');
}
