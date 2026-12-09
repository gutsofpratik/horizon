import {requestEdition} from '../runtime/edition.ts';
import type {FastifyInstance} from 'fastify';import type {AppContext} from '../app.ts';import {randomUUID} from 'node:crypto';import {createReadStream} from 'node:fs';import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';import {execFile,spawn} from 'node:child_process';import {promisify} from 'node:util';import {join} from 'node:path';import {registerFile,workspaceRoot,projectKey,publicFile} from '../tools/files.ts';import type {ToolRegistry} from '../tools/registry.ts';
export function registerFileRoutes(app:FastifyInstance,context:AppContext,tools:ToolRegistry){
 app.get('/api/conversations/:id/files',async(request:any,reply)=>{const chat=context.store.get('conversations',request.params.id)??context.ephemeral.get(request.params.id);if(!chat)return reply.code(404).send({error:'Conversation not found'});if(chat.incognito)return {files:[]};const scope=projectKey({conversationId:chat.id,projectId:chat.projectId});return {files:context.store.list('files').filter(file=>file.scope===scope&&!file.sourceFileId&&!file.artifactId).map(publicFile).sort((a:any,b:any)=>String(b.updatedAt??'').localeCompare(String(a.updatedAt??'')))};});
 app.post('/api/conversations/:id/open-folder',async(request:any,reply)=>{
  const chat=context.store.get('conversations',request.params.id)??context.ephemeral.get(request.params.id);
  if(!chat)return reply.code(404).send({error:'Conversation not found'});
  const dir=workspaceRoot({app:context,conversationId:chat.id,projectId:chat.projectId});
  await mkdir(dir,{recursive:true});
  let opened=false;
  try{
   const cmd=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
   const child=spawn(cmd,[dir],{detached:true,stdio:'ignore',windowsHide:false});
   child.on('error',()=>{});
   child.unref();
   opened=true;
  }catch{}
  return {path:dir,opened};
 });
 const previewType=(file:any)=>{const extension=String(file.name).split('.').at(-1)?.toLowerCase();return ({html:'text/html',htm:'text/html',pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',txt:'text/plain',md:'text/plain',json:'text/plain',js:'text/plain',ts:'text/plain',tsx:'text/plain',jsx:'text/plain',py:'text/plain',css:'text/plain',csv:'text/plain',log:'text/plain',xml:'text/plain',yaml:'text/plain',yml:'text/plain'} as Record<string,string>)[extension??'']??(/^text\//.test(file.mediaType??'')?'text/plain':undefined);};
 app.get('/api/files/:id/info',async(request:any,reply)=>{let file=context.store.get('files',request.params.id);if(!file)return reply.code(404).send({error:'File not found'});try{await context.ephemeral.get('fileRevisions')?.record(file);file=context.store.get('files',file.id)!;}catch{}const preview=file.previewFileId?context.store.get('files',file.previewFileId):file;return {...publicFile(file),absolutePath:undefined,mediaType:previewType(file)??file.mediaType,previewable:!!preview&&!!previewType(preview),previewUrl:preview?'/api/files/'+preview.id+'/preview?revision='+encodeURIComponent(file.contentHash??''):undefined,previewStale:!!file.previewFileId&&file.previewSourceHash!==file.contentHash};});
 app.get('/api/files/:id/versions',async(request:any,reply)=>{const file=context.store.get('files',request.params.id);if(!file)return reply.code(404).send({error:'File not found'});const service=context.ephemeral.get('fileRevisions');await service.record(file);return {revisions:service.history(file.id)};});
 app.get('/api/files/:id/compare',async(request:any,reply)=>{if(!context.store.get('files',request.params.id))return reply.code(404).send({error:'File not found'});const before=Number(request.query.before),after=Number(request.query.after);if(!Number.isSafeInteger(before)||before<1||!Number.isSafeInteger(after)||after<1)throw new Error('Choose two positive revision numbers');return context.ephemeral.get('fileRevisions').compare(request.params.id,before,after);});
 app.get('/api/files/:id/source',async(request:any,reply)=>{const file=context.store.get('files',request.params.id);if(!file)return reply.code(404).send({error:'File not found'});if(!previewType(file)?.startsWith('text/')&&previewType(file)!=='image/svg+xml')return reply.code(415).send({error:'Source view is available for text files only'});if((await stat(file.absolutePath)).size>200000)return reply.code(413).send({error:'Source exceeds the 200 KB preview limit; download the file instead'});const text=await readFile(file.absolutePath,'utf8');if(text.includes('\0'))throw new Error('Binary source cannot be displayed as text');return {text,hash:file.contentHash};});
 app.get('/api/files/:id/preview',async(request:any,reply)=>{const file=context.store.get('files',request.params.id);if(!file)return reply.code(404).send({error:'File not found'});const type=previewType(file);if(!type)return reply.code(415).send({error:'Preview is not available for this file format'});reply.header('Content-Type',type+'; charset=utf-8').header('X-Content-Type-Options','nosniff').header('Content-Security-Policy',"default-src 'none'; "+(type==='application/pdf'?'':type==='text/html'?"sandbox allow-scripts; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; ":'sandbox; ')+"frame-ancestors 'self'").header('Content-Disposition',`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);return reply.send(createReadStream(file.absolutePath));});
 app.get('/api/files/:id',async(request:any,reply)=>{const file=context.store.get('files',request.params.id);if(!file)return reply.code(404).send({error:'File not found'});reply.header('Content-Type',file.mediaType??'application/octet-stream');reply.header('X-Content-Type-Options','nosniff');reply.header('Content-Security-Policy',"default-src 'none'; sandbox");reply.header('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);return reply.send(createReadStream(file.absolutePath));});
 app.post('/api/files/upload',async(request)=>{let conversationId='';let projectId:string|undefined;const files=[];for await(const part of request.parts()){if(part.type==='field'){if(part.fieldname==='conversationId')conversationId=String(part.value);if(part.fieldname==='projectId')projectId=String(part.value);continue;}if(!conversationId)throw new Error('Conversation scope must precede files');const owner=context.store.get('conversations',conversationId)??context.ephemeral.get(conversationId);if(!owner||owner.incognito)throw new Error('Uploads require a saved conversation');if(projectId!==undefined&&projectId!==owner.projectId)throw new Error('Project scope does not match the conversation');projectId=owner.projectId;const scope=projectKey({conversationId,projectId});const directory=join(workspaceRoot({app:context,conversationId,projectId}),'uploads');await mkdir(directory,{recursive:true});const name=part.filename.replace(/[/\\\r\n]/g,'_').slice(0,160);const file=join(directory,randomUUID()+'-'+name);const bytes=await part.toBuffer();await writeFile(file,bytes);const registered=await registerFile(context,file,scope,part.mimetype);const stored=context.store.get('files',registered.id)!;stored.name=name;let text:string|undefined;if(/^text\//.test(part.mimetype)||/\.(md|txt|csv|json|js|ts|tsx|jsx|py|html|css|xml|yaml|yml|log)$/i.test(name))text=bytes.toString('utf8').slice(0,30000);context.store.put('files',{...stored,text,processingError:!text&&!part.mimetype.startsWith('image/')?'Document extraction requires the execution runtime':undefined});files.push({...publicFile({...stored,text}),text});}return {files};});
 let cachedEditors:{id:string;label:string;scheme?:string}[]|null=null;
 app.get('/api/system/editors',async()=>{
  if(cachedEditors)return {editors:cachedEditors};
  const candidates=[
   {id:'vscode',label:'VS Code',cmds:['code'],scheme:'vscode://file/'},
   {id:'antigravity',label:'Antigravity',cmds:['antigravity'],scheme:'antigravity://file/'},
   {id:'cursor',label:'Cursor',cmds:['cursor'],scheme:'cursor://file/'},
   {id:'windsurf',label:'Windsurf',cmds:['windsurf'],scheme:'windsurf://file/'},
   {id:'zed',label:'Zed',cmds:['zed'],scheme:'zed://file/'},
   {id:'sublime',label:'Sublime Text',cmds:['subl','sublime_text']},
   {id:'terminal',label:process.platform==='win32'?'Terminal':'Terminal',cmds:process.platform==='win32'?['wt','pwsh','powershell']:['x-terminal-emulator','gnome-terminal','konsole','open']},
   ...(process.platform==='win32'?[{id:'wsl',label:'WSL',cmds:['wsl']}]:[]),
  ];
  const probe=process.platform==='win32'?'where.exe':'which';
  const found:{id:string;label:string;scheme?:string}[]=[];
  await Promise.all(candidates.map(async item=>{
   for(const cmd of item.cmds){
    try{await promisify(execFile)(probe,[cmd],{timeout:1500,windowsHide:true});found.push({id:item.id,label:item.label,scheme:item.scheme});break;}catch{}
   }
  }));
  const order=['vscode','antigravity','cursor','windsurf','zed','sublime','terminal','wsl'];
  found.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  cachedEditors=found;
  return {editors:found};
 });
 app.post('/api/tools/call',async(request:any)=>{const body=request.body;const contextId=body.conversationId??'manual-workspace';const conversation=context.store.get('conversations',contextId)??context.ephemeral.get(contextId);if(conversation&&body.projectId!==undefined&&body.projectId!==conversation.projectId)throw new Error('Project scope does not match this conversation');const result=await tools.execute({id:randomUUID(),name:body.name,arguments:body.arguments??{}},{executionEnvironmentId:context.store.get('settings','main')?.executionEnvironmentId??undefined,edition:requestEdition(request),app:context,conversationId:contextId,projectId:conversation?conversation.projectId:body.projectId,incognito:!!conversation?.incognito,webSearchEnabled:conversation?.webSearchEnabled,runId:'manual:'+contextId,signal:AbortSignal.timeout(300000),emit:()=>{},loadedSkills:new Map(),vision:true,mode:(context.store.get('conversations',contextId)??context.ephemeral.get(contextId))?.mode??'chat'});return result;});
}
