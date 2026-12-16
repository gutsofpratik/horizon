export const CANONICAL_EFFORTS=['none','minimal','low','medium','high','xhigh'] as const;
export type EffortLevel=typeof CANONICAL_EFFORTS[number];

function normalizeEffortList(values:unknown):EffortLevel[]|undefined{
 if(!Array.isArray(values))return undefined;
 const valid=new Set<EffortLevel>();
 for(const item of values){
  const normalized=String(item??'').trim().toLowerCase();
  if((CANONICAL_EFFORTS as readonly string[]).includes(normalized))valid.add(normalized as EffortLevel);
 }
 if(!valid.size)return undefined;
 return CANONICAL_EFFORTS.filter(level=>valid.has(level));
}

export function extractTemplateEffortLevels(template?:string):EffortLevel[]|undefined{
 if(!template)return undefined;
 const hasEffortControl=/\b(?:effort_map|reasoning_effort)\b/i.test(template);
 if(hasEffortControl){
  const found=new Set<EffortLevel>();
  const mapBlock=template.match(/effort_map\s*=\s*\{([^}]+)\}/i);
  const scope=mapBlock?mapBlock[1]:template.split(/\n/).filter(line=>/reasoning_effort|effort_map/i.test(line)).join('\n');
  for(const level of CANONICAL_EFFORTS){
   if(new RegExp(`['"]${level}['"]`,'i').test(scope))found.add(level);
  }
  if(!mapBlock){
   for(const level of CANONICAL_EFFORTS){
    if(new RegExp(`reasoning_effort\\s*(?:==|!=|in\\s*\\[[^\\]]*)\\s*['"]${level}['"]`,'i').test(template))found.add(level);
   }
  }
  if(found.size>=2){
   if(/\benable_thinking\b/.test(template)&&!found.has('none')&&!found.has('minimal'))found.add('none');
   return CANONICAL_EFFORTS.filter(level=>found.has(level));
  }
  return ['none','low','medium','high'];
 }
 if(/\benable_thinking\b|<think>/.test(template)){
  return ['none','high'];
 }
 return undefined;
}

export function anthropicAdaptiveThinking(modelId:string):{supportsDisable:boolean;defaultOn:boolean;supportsXhigh:boolean}|undefined{
 const latest=/claude-(?:opus|sonnet|haiku|fable|mythos)-5(?:[-.:]|$)/i.test(modelId);
 if(latest){
  const canDisable=/claude-(?:opus-5(?![-.]5)|sonnet-5(?![-.]5)|haiku-5[-.]5)(?:[-.:]|$)/i.test(modelId);
  return {supportsDisable:canDisable,defaultOn:true,supportsXhigh:true};
 }
 if(/claude-(?:opus-4[-.][678]|sonnet-4[-.]6)(?:[-.:]|$)/i.test(modelId)){
  return {supportsDisable:true,defaultOn:false,supportsXhigh:/claude-opus-4[-.][78]/i.test(modelId)};
 }
 return undefined;
}

export function resolveModelEffortLevels(input:{
 modelId:string;
 providerId?:string;
 providerType?:string;
 capabilities?:string[];
 template?:string;
 reasoningControl?:string;
 supportsDisable?:boolean;
 rawModel?:any;
 props?:any;
}):EffortLevel[]|undefined{
 const explicit=normalizeEffortList(
  input.rawModel?.supported_reasoning_levels
  ??input.rawModel?.reasoning_levels
  ??input.rawModel?.effort_levels
  ??input.rawModel?.supported_efforts
  ??input.rawModel?.effortLevels
 );
 if(explicit)return explicit;

 const templateLevels=extractTemplateEffortLevels(input.template??input.props?.chat_template);
 if(templateLevels)return templateLevels;

 const control=input.reasoningControl;
 if(control==='anthropic-adaptive')return input.supportsDisable?['none','low','medium','high','xhigh']:['low','medium','high','xhigh'];
 if(control==='anthropic-budget'||control==='gemini-budget')return input.supportsDisable?['none','high']:['high'];
 if(control==='gemini-level')return ['minimal','low','medium','high'];
 if(control==='responses-effort'||control==='chat-effort')return input.supportsDisable?['none','low','medium','high']:['low','medium','high'];

 if(!input.capabilities?.includes('thinking'))return undefined;

 const id=input.modelId??'';
 if(input.providerType==='ollama'){
  return /gpt-oss/i.test(id)?['low','medium','high']:['none','high'];
 }
 if(input.providerType==='anthropic'||input.providerType==='bedrock'){
  const adaptive=anthropicAdaptiveThinking(id);
  if(adaptive)return [...(adaptive.supportsDisable?['none' as const]:[]),'low','medium','high','xhigh'];
  if(/claude-(?:3[-.]7|4)/i.test(id))return ['none','low','medium','high'];
  return ['none','high'];
 }
 if(input.providerType==='gemini'||input.providerType==='vertex'){
  return /gemini-3/i.test(id)?['minimal','low','medium','high']:['none','low','medium','high'];
 }
 if(/gpt-5\.[1-9]|gpt-5-codex/i.test(id))return ['none','low','medium','high','xhigh'];
 if(/gpt-5/i.test(id))return ['minimal','low','medium','high'];
 if(/\bo1\b|\bo3\b|\bo4-mini/i.test(id))return ['low','medium','high'];
 return ['none','low','medium','high'];
}
