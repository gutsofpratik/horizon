import type {AppContext} from '../app.ts';
import {assistantCatalog} from '../skills/conversation-bindings.ts';
import {desktopUsesNativeExecution} from '../runtime/edition.ts';
import {repositoryInstructions} from './instruction-sources.ts';

export async function inspectCodeSettings(app:AppContext,chat:any,edition:'desktop'|'web'){
 const settings=app.store.get('settings','main')??{id:'main'};
 const project=chat.projectId?app.store.get('projects',chat.projectId):undefined;
 const assistant=chat.assistantId?assistantCatalog(app).find(item=>item.id===chat.assistantId):undefined;
 const live=chat.activeRunId?app.ephemeral.get('agent')?.getRun(chat.activeRunId):undefined;
 const run=live?.status==='running'?live:undefined;
 const providerId=run?.providerId??chat.providerId??assistant?.providerId??settings.providerId??'ollama';
 const model=run?.model??chat.model??assistant?.model??settings.model;
 const provider=app.store.get('providers',providerId);
 const native=desktopUsesNativeExecution(edition,app);
 const environment=!native&&settings.executionEnvironmentId?app.store.get('execution_environments',settings.executionEnvironmentId):undefined;
 const approvalMode=['ask','auto','full'].includes(settings.approvalMode)?settings.approvalMode:undefined;
 const warnings:string[]=[];
 if(!provider)warnings.push('The selected model provider is unavailable.');
 if(!model)warnings.push('Choose a model before sending a request.');
 if(chat.projectId&&!project)warnings.push('The saved project is unavailable.');
 if(chat.assistantId&&!assistant)warnings.push('The selected assistant is unavailable.');
 if(settings.executionEnvironmentId&&native)warnings.push('This Windows session uses native execution. The profile’s remote worker selection does not apply here.');
 if(settings.executionEnvironmentId&&!native&&!environment)warnings.push('The selected execution environment is unavailable.');
 if(settings.approvalMode!==undefined&&!approvalMode)warnings.push('The saved approval setting is invalid. Review Capabilities before starting a new request.');
 const repoIssues=new Set<string>();
 const repository=await repositoryInstructions({
  app,conversationId:chat.id,projectId:project?.id,runId:'manual:code-settings',
  signal:AbortSignal.timeout(5000),loadedSkills:new Map(),emit:(type,data)=>{
   if(type==='guidance.skipped'&&typeof data?.path==='string')repoIssues.add(data.path);
  },
 });
 if(repoIssues.size)warnings.push('Some repository instructions could not be read. Review the configured repository paths and file permissions.');
 return {
  workspace:project?.name??'Conversation workspace',
  execution:native?'Native Windows workspace':environment?.name??(edition==='web'?'Web workspace':'Desktop workspace'),
  model,provider:provider?.name??null,
  modelSource:run?'Active run':chat.model?'Conversation':assistant?.model?'Assistant':'Profile',
  assistant:assistant?.name,
  policy:{profileApproval:approvalMode??'full',toolsEnabled:settings.toolsEnabled!==false,toolFilter:Array.isArray(settings.enabledToolNames)?settings.enabledToolNames.filter(item=>typeof item==='string').length:null,webSearch:settings.webSearchEnabled!==false&&chat.webSearchEnabled!==false,remoteApproval:!!run?.remoteGrantId},
  sources:[
   ...(settings.systemPrompt?[{scope:'Profile',name:'Response preferences'}]:[]),
   ...(assistant?[{scope:'Assistant',name:assistant.name}]:[]),
   ...(project?.instructions?[{scope:'Project',name:'Project instructions'}]:[]),
   ...repository.map(item=>({scope:'Repository',name:item.path})),
  ],
  warnings,
 };
}
