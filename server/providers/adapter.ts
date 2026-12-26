import {decodeRecords,normalizeEvents} from './streams.ts';
import type {ProviderType} from './catalog.ts';
import {providerCredential} from './configuration.ts';
import {anthropicBody,geminiBody,responsesBody,nativeEvents} from './native.ts';
import {generateBedrock,vertexEndpoint} from './enterprise.ts';
import {resolveModelEffortLevels,type EffortLevel} from './effort-levels.ts';
import {selectedModelOptions,reasoningOptions,omitSampling,hasExplicitThinkingControl,isReasoningParameterError,resolvedEffort,type ProviderModelOptions} from './model-options.ts';
export {validateProvider,publicProvider,providerCredential} from './configuration.ts';
export interface Provider {id:string;name:string;type:ProviderType;baseUrl:string;apiKey?:string;apiKeyEnv?:string;modelIds?:string[];azureApi?:'chat'|'responses';modelOptions?:Record<string,ProviderModelOptions>;profileId?:string;region?:string;awsProfile?:string;projectId?:string;location?:string}
export interface GenerateRequest {model:string;messages:any[];tools?:any[];temperature?:number;numCtx?:number;maxTokens?:number;thinking?:boolean;reasoningEffort?:EffortLevel;toolChoice?:'auto'|'required';outputFormat?:'json';cacheScope?:string;autoCompact?:boolean;toolProtocol?:'envelope'}
export function normalizeSystemMessages(messages:any[]){const system=messages.filter(message=>message.role==='system');if(!system.length||system.length===1&&messages[0].role==='system')return messages;const content=system.every(message=>message.content==null||typeof message.content==='string')?system.map(message=>message.content??'').join('\n\n'):system.flatMap(message=>Array.isArray(message.content)?message.content:[{type:'text',text:message.content??''}]);return [{...system[0],content},...messages.filter(message=>message.role!=='system')];}
const base=(provider:Provider)=>{const url=provider.baseUrl.replace(/\/$/,'');return ['openai','responses'].includes(provider.type)&&new URL(url).pathname==='/'?url+'/v1':url;};
const headers=(provider:Provider)=>{const key=providerCredential(provider);return {'Content-Type':'application/json',...(provider.type==='anthropic'?{'anthropic-version':'2023-06-01',...(key?{'x-api-key':key}:{})}:provider.type==='gemini'?(key?{'x-goog-api-key':key}:{}):provider.type==='azure'?(key?{'api-key':key}:{}):(key?{Authorization:`Bearer ${key}`}:{}) )};};
export function modelContextSize(metadata:any):number|undefined {
 const raw=typeof metadata?.parameters==='object'?metadata.parameters?.num_ctx:String(metadata?.parameters??'').match(/^\s*num_ctx\s+(\d+)\s*$/m)?.[1];
 const size=Number(raw);if(Number.isSafeInteger(size)&&size>0)return size;
 if(metadata?.model_info&&typeof metadata.model_info==='object'){
  for(const [key,value] of Object.entries(metadata.model_info)){
   if(key.endsWith('.context_length')){const n=Number(value);if(Number.isSafeInteger(n)&&n>0)return n;}
  }
 }
 return undefined;
}
export function modelParameter(metadata:any,name:string):number|undefined{const raw=typeof metadata?.parameters==='object'?metadata.parameters?.[name]:String(metadata?.parameters??'').match(new RegExp('^\\s*'+name+'\\s+(-?\\d+(?:\\.\\d+)?)\\s*$','m'))?.[1];const value=Number(raw);return raw!==undefined&&Number.isFinite(value)?value:undefined;}
function extractContextLength(model:any):number|undefined{
 const candidates=[model?.context_length,model?.contextLength,model?.max_context_length,model?.vram_fit_context_length,model?.loaded_context_length,model?.max_model_len,model?.inputTokenLimit,model?.context_window,model?.top_provider?.context_length,model?.default_generation_settings?.n_ctx,model?.n_ctx];
 for(const raw of candidates){const n=Number(raw);if(Number.isSafeInteger(n)&&n>0)return n;}
 return undefined;
}
function extractOutputLength(model:any):number|undefined{
 const candidates=[model?.outputTokenLimit,model?.max_output_tokens,model?.top_provider?.max_completion_tokens,model?.max_completion_tokens];
 for(const raw of candidates){const n=Number(raw);if(Number.isSafeInteger(n)&&n>0)return n;}
 return undefined;
}
async function fetchJsonOptional(url:string,headersInit:HeadersInit,signal:AbortSignal){
 try{const response=await fetch(url,{headers:headersInit,redirect:'error',signal});if(response.ok)return await response.json();}catch{}
 return undefined;
}
function matchRemoteModel(id:string,remoteModels:any[],props?:any){
 const target=id.replace(/^models\//,'').toLowerCase();
 const normalized=(item:any)=>String(item?.id??item?.name?.replace(/^models\//,'')??'').toLowerCase();
 const exact=remoteModels.find(item=>normalized(item)===target||String(item?.displayName??item?.display_name??'').toLowerCase()===target);
 const partial=exact??remoteModels.find(item=>{const name=normalized(item);return name&&(name.includes(target)||target.includes(name));});
 const loaded=remoteModels.filter(item=>item?.loaded===true||item?.status?.value==='loaded');
 const single=partial??(loaded.length===1?loaded[0]:remoteModels.length===1?remoteModels[0]:undefined);
 const propsMatches=!!props&&(!remoteModels.length||single?.loaded===true||single?.status?.value==='loaded'||String(props.model_alias??'').toLowerCase().includes(target));
 const contextTokens=extractContextLength(single)??(propsMatches?extractContextLength(props):undefined);
 const outputTokens=extractOutputLength(single)??(propsMatches?extractOutputLength(props):undefined);
 const temperature=typeof props?.default_generation_settings?.params?.temperature==='number'&&propsMatches?props.default_generation_settings.params.temperature:undefined;
 const capabilities=new Set<string>(Array.isArray(single?.capabilities)?single.capabilities:[]);
 if(propsMatches&&props?.modalities?.vision)capabilities.add('vision');
 if(single?.thinking===true)capabilities.add('thinking');
 if(propsMatches&&/effort_map|reasoning/i.test(String(props?.chat_template??'')))capabilities.add('thinking');
 return {matched:single,contextTokens,outputTokens,temperature,capabilities:[...capabilities]};
}
async function probeRemoteMetadata(provider:Provider,signal?:AbortSignal,cachedModelsJson?:any){
 if(provider.id==='builtin'||['ollama','bedrock','vertex'].includes(provider.type)||!provider.baseUrl)return {models:[] as any[],props:undefined as any};
 try{new URL(provider.baseUrl);}catch{return {models:[] as any[],props:undefined as any};}
 const timeout=AbortSignal.timeout(2500);
 const probeSignal=signal?AbortSignal.any([signal,timeout]):timeout;
 const apiBase=base(provider);
 const root=apiBase.replace(/\/v1$/i,'');
 const hdrs=headers(provider);
 const [modelsJson,propsJson]=await Promise.all([
  cachedModelsJson!==undefined?Promise.resolve(cachedModelsJson):fetchJsonOptional(apiBase+'/models',hdrs,probeSignal),
  ['openai','responses','azure'].includes(provider.type)&&root?fetchJsonOptional(root+'/props',hdrs,probeSignal):Promise.resolve(undefined),
 ]);
 let list:any[]=modelsJson?.data??modelsJson?.models??[];
 if(['openai','responses'].includes(provider.type)&&root&&!list.some(item=>extractContextLength(item))){
  const v0=await fetchJsonOptional(root+'/api/v0/models',hdrs,probeSignal);
  if(Array.isArray(v0?.data)&&v0.data.length)list=v0.data;
 }
 return {models:list,props:propsJson};
}
export async function modelConfiguration(provider:Provider,model:string,signal?:AbortSignal){
 if(provider.id==='builtin'){const response=await checked(await fetch(base(provider).replace(/\/v1$/,'')+'/configuration?model='+encodeURIComponent(model),{headers:headers(provider),signal:signal??AbortSignal.timeout(1800000)}));return response.json();}
 if(provider.type==='ollama'){
  const response=await checked(await fetch(base(provider)+'/api/show',{method:'POST',headers:headers(provider),body:JSON.stringify({model}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000)}));
  const metadata=await response.json();return {contextTokens:modelContextSize(metadata),outputTokens:modelParameter(metadata,'num_predict'),temperature:modelParameter(metadata,'temperature'),capabilities:metadata.capabilities??[],parameters:metadata.parameters};
 }
 if(provider.type==='gemini'&&provider.baseUrl){
  const timeout=AbortSignal.timeout(2500);
  const meta=await fetchJsonOptional(`${base(provider)}/models/${encodeURIComponent(model.replace(/^models\//,''))}`,headers(provider),signal?AbortSignal.any([signal,timeout]):timeout);
  if(meta){const contextTokens=extractContextLength(meta);const outputTokens=extractOutputLength(meta);if(contextTokens||outputTokens)return {contextTokens,outputTokens,capabilities:meta.thinking?['thinking']:[]};}
 }
 const probe=await probeRemoteMetadata(provider,signal);
 const info=matchRemoteModel(model,probe.models,probe.props);
 if(info.contextTokens||info.outputTokens||info.capabilities.length)return {contextTokens:info.contextTokens,outputTokens:info.outputTokens,temperature:info.temperature,capabilities:info.capabilities};
 return undefined;
}
async function responseErrorMessage(response:Response){
 const text=await response.text();
 let error=text;
 try{const body=JSON.parse(text);error=body.error?.message??body.error??text;}catch{}
 return String(error);
}
async function checked(response:Response){if(!response.ok){throw new Error(`${response.status}: ${(await responseErrorMessage(response)).slice(0,1500)}`);}return response;}
function enrichConnectionModel(provider:Provider,model:any,explicitlyListed=false){
 const capabilities=new Set<string>(Array.isArray(model.capabilities)?model.capabilities:[]);
 const supported=Array.isArray(model.supported_parameters)?model.supported_parameters:undefined;
 if(supported?.some((param:string)=>param==='reasoning'||param==='include_reasoning'))capabilities.add('thinking');
 if(supported?.includes('tools'))capabilities.add('tools');
 if(Array.isArray(model.architecture?.input_modalities)&&model.architecture.input_modalities.includes('image'))capabilities.add('vision');
 if(model.thinking===true)capabilities.add('thinking');
 if(provider.id==='builtin'||provider.type==='ollama')return {...model,capabilities:[...capabilities]};
 const declared=!!model.local||model.capabilitiesKnown===true||(Array.isArray(model.capabilities)&&model.capabilities.length>0)||!!supported||typeof model.thinking==='boolean';
 if(!declared||explicitlyListed)capabilities.add('thinking');
 const reasoningMode=model.reasoningMode??(capabilities.has('thinking')?(provider.type==='openai'?'native':'summary'):undefined);
 const effortLevels=resolveModelEffortLevels({modelId:model.id??model.name??'',providerId:provider.id,providerType:provider.type,capabilities:[...capabilities],rawModel:model,props:model.props});
 return {
  ...model,
  capabilities:[...capabilities],
  reasoningMode,
  ...(effortLevels?.length?{effortLevels}:{}),
  capabilitiesKnown:declared?true:(model.capabilitiesKnown??false),
  reportedCapabilities:declared?true:!!model.local,
 };
}
async function ollamaModelEntry(provider:Provider,model:any,signal?:AbortSignal){
 const id=model.name??model.id;
 let metadata:any;
 try{
  const timeout=AbortSignal.timeout(3000);
  const showSignal=signal?AbortSignal.any([signal,timeout]):timeout;
  const res=await fetch(base(provider)+'/api/show',{method:'POST',headers:headers(provider),body:JSON.stringify({model:id}),redirect:'error',signal:showSignal});
  if(res.ok)metadata=await res.json();
 }catch{}
 const hasCaps=Array.isArray(metadata?.capabilities);
 const fallbackCaps=Array.isArray(model.capabilities)&&model.capabilities.length?model.capabilities:(/gpt-oss|deepseek-r1|qwen3|qwq|magistral|cogito/i.test(id)?['thinking']:[]);
 const capabilities=hasCaps?metadata.capabilities:fallbackCaps;
 const contextLength=modelContextSize(metadata);
 const effortLevels=resolveModelEffortLevels({modelId:id,providerId:provider.id,providerType:provider.type,capabilities,template:metadata?.template});
 return {
  id,
  name:id,
  providerId:provider.id,
  providerName:provider.name,
  ...(model.size!==undefined?{size:model.size}:{}),
  ...(model.details!==undefined?{details:model.details}:{}),
  ...(contextLength?{contextLength}:{}),
  capabilities,
  reportedCapabilities:hasCaps,
  capabilitiesKnown:hasCaps,
  ...(capabilities.includes('thinking')?{reasoningMode:'native'}:{}),
  ...(effortLevels?.length?{effortLevels}:{}),
 };
}
export async function listModels(provider:Provider,signal?:AbortSignal){
 const configured=(models:any[])=>models.map(model=>{const options=selectedModelOptions(provider,model.id);if(!options)return model;const capabilities=new Set<string>(model.capabilities??[]);if(options.thinkingControl!=='provider-default')capabilities.add('thinking');for(const name of ['vision','tools'] as const)if(options[name]===true)capabilities.add(name);else if(options[name]===false)capabilities.delete(name);const nextCaps=[...capabilities];const effortLevels=resolveModelEffortLevels({modelId:model.id??model.name??'',providerId:provider.id,providerType:provider.type,capabilities:nextCaps,reasoningControl:options.thinkingControl,supportsDisable:options.supportsDisable,rawModel:model});return {...model,capabilities:nextCaps,...(effortLevels?.length?{effortLevels}:{}),...(options.thinkingControl!=='provider-default'?{capabilitiesKnown:true,reasoningMode:'summary',reasoningControl:options.thinkingControl}:{}),capabilityOrigin:'user-configuration',configuredCapabilities:{vision:options.vision,tools:options.tools,thinking:options.thinkingControl!=='provider-default'}};});
 if(provider.modelIds?.length){
  if(provider.type==='ollama')return configured(await Promise.all(provider.modelIds.map(id=>ollamaModelEntry(provider,{id},signal))));
  const probe=await probeRemoteMetadata(provider,signal);
  return configured(provider.modelIds.map(id=>{
   const info=matchRemoteModel(id,probe.models,probe.props);
   return enrichConnectionModel(provider,{id,name:id,providerId:provider.id,providerName:provider.name,capabilities:[...info.capabilities],supported_parameters:info.matched?.supported_parameters,architecture:info.matched?.architecture,thinking:info.matched?.thinking,effortLevels:info.matched?.effortLevels,supported_reasoning_levels:info.matched?.supported_reasoning_levels,reasoning_levels:info.matched?.reasoning_levels,effort_levels:info.matched?.effort_levels,props:probe.props,reportedCapabilities:false,capabilitiesKnown:false,...(info.contextTokens?{contextLength:info.contextTokens}:{}),...(info.outputTokens?{outputLength:info.outputTokens}:{}),...(info.temperature!==undefined?{temperature:info.temperature}:{})},true);
  }));
 }
 if(['bedrock','vertex','azure'].includes(provider.type))throw new Error('Enter exact model or deployment IDs for '+provider.name+'; automatic discovery is unavailable');
 const response=await checked(await fetch(base(provider)+(provider.type==='ollama'?'/api/tags':'/models'),{headers:headers(provider),redirect:'error',signal:signal??AbortSignal.timeout(8000)}));const json=await response.json();
 if(provider.type==='ollama')return configured(await Promise.all((json.models??[]).map((model:any)=>ollamaModelEntry(provider,model,signal))));
 const probe=await probeRemoteMetadata(provider,signal,json);
 return configured((probe.models.length?probe.models:json.data??json.models??[]).map((model:any)=>{
  const id=model.id??model.name?.replace(/^models\//,'');
  const propsMatches=probe.props&&(model.loaded===true||model.status?.value==='loaded'||String(probe.props.model_alias??'').toLowerCase()===String(id??'').toLowerCase());
  const contextLength=extractContextLength(model)??(propsMatches?extractContextLength(probe.props):undefined);
  const outputLength=extractOutputLength(model)??(propsMatches?extractOutputLength(probe.props):undefined);
  const temperature=typeof model.temperature==='number'?model.temperature:(propsMatches&&typeof probe.props?.default_generation_settings?.params?.temperature==='number'?probe.props.default_generation_settings.params.temperature:undefined);
  const extraCaps=[
   ...(propsMatches&&probe.props?.modalities?.vision?['vision']:[]),
   ...(propsMatches&&/effort_map|reasoning/i.test(String(probe.props?.chat_template??''))?['thinking']:[]),
  ];
  const capabilities=[...new Set([...(Array.isArray(model.capabilities)?model.capabilities:[]),...extraCaps])];
  return enrichConnectionModel(provider,{id,name:model.displayName??model.display_name??model.name??model.id,providerId:provider.id,providerName:provider.name,capabilities,supported_parameters:model.supported_parameters,architecture:model.architecture,thinking:model.thinking,effortLevels:model.effortLevels,supported_reasoning_levels:model.supported_reasoning_levels,reasoning_levels:model.reasoning_levels,effort_levels:model.effort_levels,props:propsMatches?probe.props:undefined,reportedCapabilities:!!model.local,local:!!model.local,loaded:model.loaded,reasoningMode:model.reasoningMode,capabilitiesKnown:model.capabilitiesKnown,runtimeInfo:model.runtimeInfo,...(contextLength?{contextLength}:{}),...(outputLength?{outputLength}:{}),...(temperature!==undefined?{temperature}:{})});
 }));
}
async function postWithReasoningFallback(url:string,headersInit:HeadersInit,buildBody:(allowDefaultReasoning:boolean,includeUsage:boolean)=>any,allowFallback:boolean,signal:AbortSignal,requestUsage=false){
 let allowDefaultReasoning=true;
 let includeUsage=requestUsage;
 while(true){
  const body=JSON.stringify(buildBody(allowDefaultReasoning,includeUsage));
  const response=await fetch(url,{method:'POST',headers:headersInit,body,redirect:'error',signal});
  if(response.ok)return {response,reasoningFallback:!allowDefaultReasoning};
  const message=await responseErrorMessage(response);
  if(includeUsage&&[400,422].includes(response.status)&&/\b(?:stream_options|include_usage)\b/i.test(message)){
   includeUsage=false;
   continue;
  }
  if(allowDefaultReasoning&&allowFallback&&isReasoningParameterError(response.status,message)&&JSON.stringify(buildBody(false,includeUsage))!==body){
   allowDefaultReasoning=false;
   continue;
  }
  throw new Error(response.status+': '+message.slice(0,1500));
 }
}
export async function* generate(provider:Provider,request:GenerateRequest,signal:AbortSignal):AsyncGenerator<any>{
 request={...request,messages:normalizeSystemMessages(request.messages)};
 const options=selectedModelOptions(provider,request.model);
 const allowFallback=!hasExplicitThinkingControl(options)&&provider.id!=='builtin';
 if(provider.type==='bedrock'){yield* generateBedrock(provider,request,signal);return;}
 if(['anthropic','gemini','vertex','responses'].includes(provider.type)||provider.type==='azure'&&provider.azureApi!=='chat'){
  const vertex=provider.type==='vertex'?await vertexEndpoint(provider,request.model):undefined;
  const path=provider.type==='anthropic'?'/messages':provider.type==='gemini'?`/models/${encodeURIComponent(request.model.replace(/^models\//,''))}:streamGenerateContent?alt=sse`:'/responses';
  const buildBody=(allowDefault:boolean)=>provider.type==='anthropic'?anthropicBody(request,options,provider,allowDefault):['gemini','vertex'].includes(provider.type)?geminiBody(request,options,provider,allowDefault):responsesBody(request,options,provider,allowDefault);
  const {response,reasoningFallback}=await postWithReasoningFallback(vertex?.url??base(provider)+path,{...headers(provider),...vertex?.headers},buildBody,allowFallback,signal);
  if(reasoningFallback&&(request.thinking===true||request.reasoningEffort!==undefined))yield {type:'reasoning_fallback'};
  if(!response.body)throw new Error('Model returned no stream');yield* nativeEvents(decodeRecords(response.body,'sse',signal),provider.type);return;
 }
 if(provider.type==='ollama')request={...request,messages:request.messages.map(({providerData,...message})=>message)};
 const effort=resolvedEffort(request);
 if(provider.type==='openai'||provider.type==='azure'&&provider.azureApi==='chat')request={...request,messages:request.messages.map(message=>{const {images,providerData,...rest}=message;return images?.length?{...rest,content:[{type:'text',text:message.content},...images.map((image:string)=>({type:'image_url',image_url:{url:`data:image/${image.startsWith('iVBOR')?'png':'jpeg'};base64,${image}`}}))]}:rest;})};
 const requestUsage=provider.type==='openai'&&provider.id!=='builtin'&&['api.openai.com','localhost','127.0.0.1','[::1]'].includes(new URL(provider.baseUrl).hostname);
 const buildBody=(allowDefault:boolean,includeUsage:boolean)=>provider.type==='ollama'?{model:request.model,messages:request.messages,stream:true,keep_alive:-1,options:{...(request.numCtx?{num_ctx:request.numCtx}:{}),...(request.maxTokens!==undefined?{num_predict:request.maxTokens}:{}),...(request.temperature!==undefined?{temperature:request.temperature}:{})},...(request.outputFormat?{format:request.outputFormat}:{}),...(request.tools?.length?{tools:request.tools}:{}),...(allowDefault&&effort?{think:/gpt-oss/i.test(request.model)?(effort==='xhigh'?'high':effort==='none'||effort==='minimal'?'low':effort):effort!=='none'}:{})}:{model:request.model,messages:request.messages,stream:true,...(includeUsage?{stream_options:{include_usage:true}}:{}),...(request.outputFormat?{response_format:{type:'json_object'}}:{}),...(!omitSampling(options,request,provider,allowDefault)&&request.temperature!==undefined?{temperature:request.temperature}:{}),...reasoningOptions(request,options,provider,allowDefault),...(request.maxTokens!==undefined?{max_tokens:request.maxTokens}:{}),...(provider.id==='builtin'?{thinking:effort!==undefined&&effort!=='none',reasoning_effort:effort,cache_scope:request.cacheScope,auto_compact:request.autoCompact===true,...(request.toolProtocol?{tool_protocol:request.toolProtocol}:{})}:{}),...(request.tools?.length?{tools:request.tools,tool_choice:request.toolChoice??'auto'}:{})};
 const {response,reasoningFallback}=await postWithReasoningFallback(base(provider)+(provider.type==='ollama'?'/api/chat':'/chat/completions'),headers(provider),buildBody,allowFallback,signal,requestUsage);
 if(reasoningFallback&&(request.thinking===true||request.reasoningEffort!==undefined))yield {type:'reasoning_fallback'};
 if(!response.body)throw new Error('Model returned no stream');
 try{yield* normalizeEvents(decodeRecords(response.body,provider.type==='ollama'?'ndjson':'sse',signal),provider.type==='ollama'?'ollama':'openai');}catch(error){if(signal.aborted)throw new DOMException('Model generation cancelled','AbortError');if((error as Error).message==='terminated')throw new Error('The model connection closed before generation finished. No incomplete tool call was executed.',{cause:error});throw error;}
}
