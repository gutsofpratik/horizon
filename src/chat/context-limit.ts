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
