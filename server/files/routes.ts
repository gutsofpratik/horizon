import {isGenOfficeDocument} from '../../packages/contracts/src/document-preview.ts';
import {registerDocumentActions} from './document-actions.ts';
import {desktopUsesNativeExecution,requestEdition} from '../runtime/edition.ts';
import type {FastifyInstance} from 'fastify';import type {AppContext} from '../app.ts';import {randomUUID} from 'node:crypto';import {createReadStream} from 'node:fs';import {mkdir,open,unlink,readFile,stat} from 'node:fs/promises';import {execFile,spawn} from 'node:child_process';import {promisify} from 'node:util';import {join} from 'node:path';import {safePath,workspaceRoot,projectKey,publicFile,digest} from '../tools/files.ts';
import {z} from 'zod';
import type {FastifyRequest} from 'fastify';
import type {Entity} from '../storage/database.ts';import type {ToolRegistry} from '../tools/registry.ts';
export function registerFileRoutes(app:FastifyInstance,context:AppContext,tools:ToolRegistry){
 registerDocumentActions(app,context,tools);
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
 async function uploadBatch(request:FastifyRequest,projectId?:string){
  let conversationId='',claimedProjectId:string|undefined,uploadId:string|undefined;
  let location:{scope:string;directory:string;ownerKey:string}|undefined;
  const files:Entity[]=[];
  const fingerprints:string[]=[];
  let keepFiles=false;
  const target=()=>{
   if(projectId){
    if(!context.store.get('projects',projectId))throw new Error('Save the project before attaching files');
    return {conversationId:'',projectId,ownerKey:'project:'+projectId};
   }
   const owner=conversationId&&context.store.get('conversations',conversationId);
   if(!owner||owner.incognito)throw new Error('Uploads require a saved conversation');
   if(claimedProjectId!==undefined&&claimedProjectId!==owner.projectId)throw new Error('Project scope does not match the conversation');
   return {conversationId,projectId:owner.projectId,ownerKey:'conversation:'+conversationId};
  };
  const receipt=()=>{
   if(!uploadId||!location)return;
   const saved=context.store.get('upload_batches',uploadId);
   if(!saved)return;
   if(saved.scope!==location.scope||saved.ownerKey!==location.ownerKey)throw new Error('This upload belongs to another workspace');
   // Only replay a receipt for the same ordered batch, including the bytes.
   if(saved.fingerprints&&(saved.fingerprints.length!==fingerprints.length||
    saved.fingerprints.some((value:string,index:number)=>value!==fingerprints[index]))){
    throw Object.assign(new Error('The files changed since this upload was accepted. Select them again to start a new upload.'),{statusCode:409});
   }
   const prior=saved.fileIds.map((id:string)=>context.store.get('files',id));
   if(prior.some((file:Entity|undefined)=>!file))throw new Error('This upload was already accepted and a file was removed');
   return {files:prior.map(publicFile),project:projectId?context.store.get('projects',projectId):undefined};
  };
  try{
   for await(const part of request.parts()){
    if(part.type==='field'){
     if(location)throw new Error('Upload fields must precede files');
     if(part.fieldname==='conversationId')conversationId=String(part.value);
     if(part.fieldname==='projectId')claimedProjectId=String(part.value);
     if(part.fieldname==='uploadId')uploadId=z.uuid().parse(part.value);
     continue;
    }
    if(!location){
     const owner=target();
     const directory=await safePath(workspaceRoot({app:context,...owner}),'uploads');
     location={scope:projectKey(owner),directory,ownerKey:owner.ownerKey};
    }
    const id=randomUUID(),name=part.filename.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,160).replace(/[. ]+$/,'')||'attachment';
    const absolutePath=join(location.directory,id+'-'+name);
    const bytes=await part.toBuffer();
    if(uploadId){
     fingerprints.push(digest(JSON.stringify([name,part.mimetype,digest(bytes)])));
     if(context.store.get('upload_batches',uploadId))continue;
    }
    const text=/^text\//.test(part.mimetype)||/\.(md|txt|csv|json|js|ts|tsx|jsx|py|html|css|xml|yaml|yml|log)$/i.test(name)?bytes.toString('utf8').slice(0,30000):undefined;
    await mkdir(location.directory,{recursive:true});
    const stream=await open(absolutePath,'wx',0o600);
    files.push({id,absolutePath,scope:location.scope,name,size:bytes.length,mediaType:part.mimetype,origin:'upload',text,
     processingError:text===undefined&&!part.mimetype.startsWith('image/')?'Document extraction requires the execution runtime':undefined});
    try{await stream.writeFile(bytes);}finally{await stream.close();}
   }
   if(!location)throw new Error('Select files to upload');
   const owner=target();
   if(projectKey(owner)!==location.scope||owner.ownerKey!==location.ownerKey)throw new Error('The workspace changed while uploading. Select your files again.');
   const result=context.store.transaction(()=>{
    const accepted=receipt();
    if(accepted)return {accepted,isNew:false};
    const saved=files.map(file=>context.store.put('files',file));
    const fileIds=saved.map(file=>file.id);
    const previous=projectId?context.store.get('projects',projectId):undefined;
    const project=previous?context.store.put('projects',{...previous,fileIds:[...new Set([...(previous.fileIds??[]),...fileIds])]}):undefined;
    if(uploadId)context.store.put('upload_batches',{id:uploadId,scope:location!.scope,ownerKey:location!.ownerKey,fileIds,fingerprints});
    return {accepted:{files:saved.map(publicFile),project},isNew:true};
   });
   keepFiles=result.isNew;
   return result.accepted;
  }finally{
   if(!keepFiles)await Promise.allSettled(files.map(file=>unlink(file.absolutePath)));
  }
 }
 app.get<{Params:{id:string}}>('/api/projects/:id/files',async(request,reply)=>{
  const project=context.store.get('projects',request.params.id);
  if(!project)return reply.code(404).send({error:'Project not found'});
  const scope=projectKey({projectId:project.id,conversationId:''});
  return {files:await Promise.all((project.fileIds??[]).map(async(id:string)=>{
   const file=context.store.get('files',id);
   if(!file||file.scope!==scope)return {id,name:'Unavailable file',available:false};
   const available=await stat(file.absolutePath).then(value=>value.isFile()).catch(()=>false);
   return {id,name:file.name,size:file.size,mediaType:file.mediaType,available,...(available?{url:'/api/files/'+id,previewable:isGenOfficeDocument(file.name)||!!previewType(file)||!!file.previewFileId}:{})};
  }))};
 });
 app.delete<{Params:{id:string;file:string}}>('/api/projects/:id/files/:file',(request,reply)=>{
  const project=context.store.get('projects',request.params.id);
  if(!project)return reply.code(404).send({error:'Project not found'});
  return context.store.put('projects',{...project,fileIds:(project.fileIds??[]).filter((id:string)=>id!==request.params.file)});
 });
 app.post('/api/files/upload',request=>uploadBatch(request));
 app.post<{Params:{id:string}}>('/api/projects/:id/files',request=>uploadBatch(request,request.params.id));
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
 app.post('/api/tools/call',async(request:any)=>{const body=request.body;const edition=requestEdition(request);const native=desktopUsesNativeExecution(edition,context);if(native&&body.executionEnvironmentId)throw new Error('This Windows desktop action requires local execution. Use a supported Horizon client for the remote worker.');const contextId=body.conversationId??'manual-workspace';const conversation=context.store.get('conversations',contextId)??context.ephemeral.get(contextId);if(conversation&&body.projectId!==undefined&&body.projectId!==conversation.projectId)throw new Error('Project scope does not match this conversation');const result=await tools.execute({id:randomUUID(),name:body.name,arguments:body.arguments??{}},{executionEnvironmentId:native?undefined:context.store.get('settings','main')?.executionEnvironmentId??undefined,edition,app:context,conversationId:contextId,projectId:conversation?conversation.projectId:body.projectId,incognito:!!conversation?.incognito,webSearchEnabled:conversation?.webSearchEnabled,runId:'manual:'+contextId,signal:AbortSignal.timeout(300000),emit:()=>{},loadedSkills:new Map(),vision:true,mode:(context.store.get('conversations',contextId)??context.ephemeral.get(contextId))?.mode??'chat'});return result;});
}
