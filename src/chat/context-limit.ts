export interface ComposerContextState{
 isLocalBuiltin:boolean;
 contextLimit:number|null;
 isModelDefault:boolean;
 usedTokens:number;
 usagePct:number;
 remainingTokens:number|null;
}

/** Resolve composer context limits strictly separating Horizon local Model defaults from Cloud/API models. */
export function resolveComposerContextState({
 settings,
 selectedModel,
 modelContextTokens,
 usingModelDefaults,
 contextUsedTokens=0,
 draftText='',
}:{
 settings:any;
 selectedModel?:any;
 modelContextTokens?:number|null;
 usingModelDefaults?:boolean;
 contextUsedTokens?:number;
 draftText?:string;
}):ComposerContextState{
 const isLocalBuiltin=(selectedModel?.providerId??settings?.providerId)==='builtin';
 const resolved=isLocalBuiltin
  ?Number(modelContextTokens??selectedModel?.runtimeInfo?.contextTokens??selectedModel?.contextLength??settings?.modelDefaults?.minimumContext??4096)
  :(modelContextTokens??selectedModel?.runtimeInfo?.contextTokens??selectedModel?.contextLength);
 const contextLimit=typeof resolved==='number'&&resolved>0?resolved:null;
 const isModelDefault=isLocalBuiltin&&!selectedModel?.runtimeInfo?.contextTokens&&(!!usingModelDefaults||(!modelContextTokens&&!selectedModel?.contextLength));
 const draftTokens=Math.ceil((draftText?.length??0)/4);
 const usedTokens=Math.max(0,Number(contextUsedTokens??0)+draftTokens);
 const usagePct=contextLimit?Math.min(100,Math.round((usedTokens/contextLimit)*100)):0;
 const remainingTokens=contextLimit!==null?Math.max(0,contextLimit-usedTokens):null;
 return {isLocalBuiltin,contextLimit,isModelDefault,usedTokens,usagePct,remainingTokens};
}

function messageChars(message:any){
 const contentLen=String(message?.content??'').length;
 const toolsLen=Array.isArray(message?.tool_calls)?JSON.stringify(message.tool_calls).length:0;
 return contentLen+toolsLen;
}

function usageTokens(message:any):number{
 const u=message?.usage;
 if(u){
  const total=Number(u.total_tokens??0);
  if(total>0)return total;
  const sum=Number(u.prompt_tokens??u.input_tokens??0)+Number(u.completion_tokens??u.output_tokens??0);
  if(sum>0)return sum;
 }
 return Number(message?.inputTokens??0)||0;
}

/** Estimate active prompt tokens for the UI context meter, respecting compaction checkpoints without double-counting prior turns. */
export function estimateConversationUsedTokens(conversation:any):number{
 const messages=(conversation?.messages??[]).filter((m:any)=>!m?.messageIndexOnly);
 const compaction=conversation?.compaction;
 const hasCompaction=Boolean(compaction?.boundaryId&&compaction?.summary);
 const boundaryIdx=hasCompaction?messages.findIndex((m:any)=>m.id===compaction.boundaryId):-1;
 const activeTail=hasCompaction&&boundaryIdx>=0?messages.slice(boundaryIdx+1):messages;
 let lastUsageIdx=-1;
 let lastUsageTokens=0;
 for(let i=activeTail.length-1;i>=0;i--){
  const msg=activeTail[i];
  const tok=usageTokens(msg);
  if(tok<=0)continue;
  if(hasCompaction&&boundaryIdx<0&&compaction.createdAt&&msg.createdAt&&String(msg.createdAt)<String(compaction.createdAt))continue;
  lastUsageIdx=i;
  lastUsageTokens=tok;
  break;
 }
 if(lastUsageIdx>=0){
  const trailingChars=activeTail.slice(lastUsageIdx+1).reduce((sum:number,m:any)=>sum+messageChars(m),0);
  return lastUsageTokens+Math.ceil(trailingChars/2.4);
 }
 const summaryChars=hasCompaction?String(compaction.summary).length:0;
 const tailChars=activeTail.reduce((sum:number,m:any)=>sum+messageChars(m),0);
 return Math.ceil((summaryChars+tailChars)/2.4);
}
