import {z} from 'zod';
import {anthropicAdaptiveThinking} from './effort-levels.ts';
import type {GenerateRequest,Provider} from './adapter.ts';

export const modelOption=z.object({
 thinkingControl:z.enum(['provider-default','anthropic-adaptive','anthropic-budget','gemini-budget','gemini-level','responses-effort','chat-effort']).default('provider-default'),
 effort:z.enum(['none','minimal','low','medium','high','xhigh']).default('medium'),
 fastEffort:z.enum(['none','minimal','low','medium','high','xhigh']).default('low'),
 budgetTokens:z.number().int().min(1024).max(131072).optional(),
 supportsDisable:z.boolean().default(false),
 omitTemperature:z.boolean().default(false),
 includeSummary:z.boolean().default(false),
 vision:z.boolean().optional(),
 tools:z.boolean().optional(),
}).strict();
export type ProviderModelOptions=z.infer<typeof modelOption>;
export const modelOptions=z.record(z.string().min(1).max(300),modelOption).refine(value=>Object.keys(value).length<=200,'At most 200 model configurations are supported');
export function selectedModelOptions(provider:Provider,model:string){const value=provider.modelOptions?.[model];return value?modelOption.parse(value):undefined;}
export function validateModelOptions(provider:Provider){
 if(!provider.modelOptions)return;
 const options=modelOptions.parse(provider.modelOptions);
 const protocols:Record<string,string[]>={
  'provider-default':['openai','responses','anthropic','gemini','azure','vertex','bedrock','ollama'],
  'anthropic-adaptive':['anthropic','bedrock'],'anthropic-budget':['anthropic','bedrock'],
  'gemini-budget':['gemini','vertex'],'gemini-level':['gemini','vertex'],
  'responses-effort':['responses','azure'],'chat-effort':['openai','azure'],
 };
 for(const [id,value] of Object.entries(options)){
  if(!protocols[value.thinkingControl]?.includes(provider.type))throw new Error('The thinking control for '+id+' does not match the provider protocol');
  if(provider.type==='azure'&&value.thinkingControl!=='provider-default'&&value.thinkingControl!==((provider.azureApi??'responses')==='chat'?'chat-effort':'responses-effort'))throw new Error('The thinking control must match this Azure deployment’s selected API');
  if(value.thinkingControl==='anthropic-adaptive'&&![value.effort,value.fastEffort].every(effort=>['low','medium','high','xhigh'].includes(effort)))throw new Error('Adaptive thinking requires a supported effort level for '+id);
  if(value.thinkingControl==='gemini-level'&&![value.effort,value.fastEffort].every(effort=>['minimal','low','medium','high'].includes(effort)))throw new Error('Gemini thinking levels must be minimal, low, medium or high for '+id);
 }
}
/** A configured contract is explicit user configuration, not inferred model capability. */
export function hasExplicitThinkingControl(options?:ProviderModelOptions){
 return !!options&&options.thinkingControl!=='provider-default';
}
export function resolvedEffort(request:GenerateRequest):'none'|'minimal'|'low'|'medium'|'high'|'xhigh'|undefined{
 if(request.reasoningEffort==='none'||request.thinking===false)return 'none';
 if(['minimal','low','medium','high','xhigh'].includes(String(request.reasoningEffort)))return request.reasoningEffort as any;
 return request.thinking?'medium':undefined;
}
function defaultReasoningOptions(request:GenerateRequest,provider:Pick<Provider,'id'|'type'|'azureApi'>):Record<string,any>{
 if(provider.id==='builtin')return {};
 const effort=resolvedEffort(request);
 if(!effort)return {};
 const protocol=provider.type==='azure'?(provider.azureApi==='chat'?'openai':'responses'):provider.type;
 switch(protocol){
  case 'openai':return {reasoning_effort:effort};
  case 'responses':return {reasoning:{effort}};
  case 'anthropic':{
   const adaptive=anthropicAdaptiveThinking(request.model);
   if(adaptive){
    if(effort==='none'&&adaptive.supportsDisable)return {thinking:{type:'disabled'}};
    const level=effort==='minimal'||effort==='none'?'low':effort==='xhigh'&&!adaptive.supportsXhigh?'max':effort;
    return {thinking:{type:'adaptive',display:'summarized'},output_config:{effort:level}};
   }
   if(effort==='none')return {};
   const maxTokens=request.maxTokens??(/claude-(?:3[-.]7|4)/i.test(request.model)?16384:8192);
   if(maxTokens<=1024)return {};
   const target=effort==='minimal'||effort==='low'?1024:effort==='medium'?2048:effort==='xhigh'?16384:8192;
   return {thinking:{type:'enabled',budget_tokens:Math.max(1024,Math.min(target,maxTokens-1))}};
  }
  case 'gemini':
  case 'vertex':
   if(/gemini-3/i.test(request.model))return {thinkingConfig:{includeThoughts:effort!=='none',thinkingLevel:effort==='none'?'minimal':effort==='xhigh'?'high':effort}};
   return {thinkingConfig:effort==='none'?{thinkingBudget:0}:{includeThoughts:true,thinkingBudget:effort==='minimal'?1024:effort==='low'?2048:effort==='medium'?8192:24576}};
  default:return {};
 }
}
export function reasoningOptions(
 request:GenerateRequest,
 options?:ProviderModelOptions,
 provider?:Pick<Provider,'id'|'type'|'azureApi'>,
 allowProviderDefault=true,
){
 if(!options||options.thinkingControl==='provider-default'){
  if(!allowProviderDefault||!provider)return {};
  return defaultReasoningOptions(request,provider);
 }
 const fast=request.thinking===false||request.reasoningEffort==='none';
 const effort=fast?options.fastEffort:request.reasoningEffort&&request.reasoningEffort!=='none'?request.reasoningEffort:options.effort;
 switch(options.thinkingControl){
  case 'anthropic-adaptive':return {thinking:fast&&options.supportsDisable?{type:'disabled'}:{type:'adaptive',...(options.includeSummary?{display:'summarized'}:{})},...(!(fast&&options.supportsDisable)?{output_config:{effort}}:{})};
  case 'anthropic-budget':{
   if(fast&&options.supportsDisable)return {thinking:{type:'disabled'}};
   const budget=options.budgetTokens??2048;
   if(request.maxTokens!==undefined&&request.maxTokens<=budget)throw new Error('This model’s configured thinking budget must be smaller than the response allowance. Lower its thinking budget or increase the allowance. The total context setting was not changed.');
   return {thinking:{type:'enabled',budget_tokens:budget,...(options.includeSummary?{display:'summarized'}:{})}};
  }
  case 'gemini-budget':return {thinkingConfig:{includeThoughts:options.includeSummary,thinkingBudget:fast&&options.supportsDisable?0:options.budgetTokens??-1}};
  case 'gemini-level':return {thinkingConfig:{includeThoughts:options.includeSummary,thinkingLevel:effort}};
  case 'responses-effort':return {reasoning:{effort:fast&&options.supportsDisable?'none':effort,...(options.includeSummary?{summary:'auto'}:{})}};
  case 'chat-effort':return {reasoning_effort:fast&&options.supportsDisable?'none':effort};
 }
}
export function omitSampling(
 options?:ProviderModelOptions,
 request?:GenerateRequest,
 provider?:Pick<Provider,'id'|'type'|'azureApi'>,
 allowProviderDefault=true,
){
 if(!!options?.omitTemperature||options?.thinkingControl==='anthropic-adaptive'||options?.thinkingControl==='anthropic-budget')return true;
 if(!hasExplicitThinkingControl(options)&&allowProviderDefault&&request&&provider&&(provider.type==='anthropic'||provider.type==='bedrock')){
  const reasoning=reasoningOptions(request,options,provider.type==='bedrock'?{id:provider.id,type:'anthropic'}:provider,true) as any;
  return !!reasoning.thinking&&reasoning.thinking.type!=='disabled';
 }
 return false;
}
export function isReasoningParameterError(status:number,message:string){
 return (status===400||status===422)&&(/\b(?:reasoning_effort|reasoning|thinkingConfig|thinking_budget|thinking|budget_tokens|output_config|think|effort)\b|does not support thinking|unsupported.*(?:parameter|value)|unknown parameter|extra inputs are not permitted/i.test(message));
}
