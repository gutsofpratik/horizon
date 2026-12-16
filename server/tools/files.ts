import {repositoryInstructions} from '../agent/instruction-sources.ts';
import {z} from 'zod';import {mkdir,readdir,readFile,writeFile,rename,lstat,stat,rm} from 'node:fs/promises';import {join,resolve,relative,isAbsolute,sep,basename,dirname} from 'node:path';import {randomUUID,createHash} from 'node:crypto';import type {AppContext} from '../app.ts';import {ToolError,ToolRegistry,type ToolContext} from './registry.ts';
export function projectKey(ctx:Pick<ToolContext,'projectId'|'conversationId'>){
 const scope=ctx.projectId??ctx.conversationId;
 if(typeof scope!=='string'||!scope.trim()||scope.length>200)throw new ToolError('INVALID_WORKSPACE_SCOPE','A bounded conversation or project scope is required');
 // Escape the escape character, dots and uppercase letters too: Windows paths
 // are case-insensitive, and encodeURIComponent alone preserves dot segments.
 let encoded=encodeURIComponent(scope).replace(/[_\.A-Z]/g,char=>'_'+char.charCodeAt(0).toString(16).toUpperCase()).replaceAll('%','_');
 if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(encoded))encoded='_'+encoded.charCodeAt(0).toString(16).toUpperCase()+encoded.slice(1);
 if(encoded.length>240)throw new ToolError('INVALID_WORKSPACE_SCOPE','Workspace scope is too long');
 return encoded;
}
export const workspaceRoot=(ctx:Pick<ToolContext,'app'|'conversationId'|'projectId'>)=>{const binding=ctx.app.store?.list('engine_sessions').find(row=>row.hostConversationId===ctx.conversationId&&row.engineConversationId);return binding?.workspace??join(ctx.app.dataDirectory,'workspaces',projectKey(ctx));};
export function registeredFileRoot(app:AppContext,file:any){if(file.engineSessionId){const binding=app.store.get('engine_sessions',file.engineSessionId),chat=binding&&app.store.get('conversations',binding.hostConversationId);if(!binding||!chat||projectKey({conversationId:chat.id,projectId:chat.projectId})!==file.scope)throw new ToolError('FILE_SCOPE_INVALID','Engine file ownership no longer matches its conversation');return binding.workspace;}return join(app.dataDirectory,'workspaces');}
export async function safePath(root:string,input:string){
 if(isAbsolute(input)||/^[a-z]:|^\\|^\//i.test(input))throw new ToolError('PATH_OUTSIDE_WORKSPACE','Use a relative workspace path');const target=resolve(root,input);const base=resolve(root);if(target!==base&&!target.startsWith(base+sep))throw new ToolError('PATH_OUTSIDE_WORKSPACE','Path escaped the workspace');
 await mkdir(base,{recursive:true});if((await lstat(base)).isSymbolicLink())throw new ToolError('PATH_OUTSIDE_WORKSPACE','Symbolic workspace roots are not allowed');let current=base;for(const part of relative(base,target).split(sep).filter(Boolean)){current=join(current,part);try{if((await lstat(current)).isSymbolicLink())throw new ToolError('PATH_OUTSIDE_WORKSPACE','Symbolic links are not allowed');}catch(error){if((error as any).code!=='ENOENT')throw error;}}
 return target;
}
export const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
export function publicFile(file:any){const {absolutePath,...value}=file;return {...value,url:`/api/files/${file.id}`};}
export async function registerFile(app:AppContext,absolutePath:string,scope:string,mediaType='application/octet-stream',metadata?:{origin:'web-source'|'download';sourceUrl:string;name?:string}){
 const info=await stat(absolutePath);const previous=app.store.list('files').find(file=>file.absolutePath===absolutePath);const file=app.store.put('files',{...previous,id:previous?.id??randomUUID(),absolutePath,scope,name:basename(absolutePath),size:info.size,mediaType,...metadata});const revisions=app.ephemeral.get('fileRevisions');if(revisions)try{await revisions.record(file);}catch(error){app.store.put('files',{...app.store.get('files',file.id),id:file.id,revisionError:(error as Error).message});}return publicFile(app.store.get('files',file.id)??file);
}
export function fileInContext(ctx:ToolContext,id:string){const file=ctx.app.store.get('files',id);if(!file||file.scope!==projectKey(ctx))throw new ToolError('FILE_NOT_FOUND','File is not in this workspace',{available_files:ctx.app.store.list('files').filter(item=>item.scope===projectKey(ctx)).slice(0,12).map(item=>({file_id:item.id,name:item.name})),recovery:'Use a returned file_id from available_files; do not use a filename as an ID and do not recreate a file that already exists. If it is absent, upload or create the missing file once.'});return file;}
export function registerFileTools(registry:ToolRegistry){
 const path=z.string().max(500);registry.register({name:'files_list',description:'List files and folders in this project workspace.',input:z.object({path:path.default('.')} ).strict(),handler:async(args,ctx)=>{const directory=await safePath(workspaceRoot(ctx),args.path);return {path:args.path,entries:await Promise.all((await readdir(directory,{withFileTypes:true})).filter(entry=>entry.name!=='.skills').map(async entry=>({name:entry.name,path:join(args.path,entry.name).replaceAll('\\','/'),directory:entry.isDirectory(),size:entry.isFile()?(await stat(join(directory,entry.name))).size:0}))) };}});
 registry.register({name:'files_read',description:'Read a bounded text file by workspace path.',input:z.object({path,offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(30000).default(12000)}).strict(),handler:async(args,ctx)=>{const file=await safePath(workspaceRoot(ctx),args.path);if((await stat(file)).size>10*1024*1024)throw new ToolError('FILE_TOO_LARGE','Use document extraction for large files');const text=await readFile(file,'utf8');return {instructions:await repositoryInstructions(ctx,[dirname(args.path)]),path:args.path,text:text.slice(args.offset,args.offset+args.limit),hash:digest(text),truncated:text.length>args.offset+args.limit,nextOffset:args.offset+args.limit};}});
 registry.register({name:'files_write',description:'Write UTF-8 text inside this workspace and return a real downloadable file.',input:z.object({path,text:z.string().max(500000),expected_hash:z.string().regex(/^[a-f0-9]{64}$/i,'Use a SHA-256 hash returned by files_read; omit expected_hash when creating a new file').optional()}).strict(),handler:async(args,ctx)=>{const file=await safePath(workspaceRoot(ctx),args.path);const existing=await stat(file).catch((error:any)=>{if(error.code==='ENOENT')return null;throw error;});if(existing&&!args.expected_hash)throw new ToolError('FILE_CONFLICT','File already exists; read it and supply expected_hash before overwriting');if(args.expected_hash){const previous=await readFile(file);if(digest(previous)!==args.expected_hash)throw new ToolError('FILE_CONFLICT','File changed; read it again before editing');}await mkdir(dirname(file),{recursive:true});const temporary=file+'.'+randomUUID()+'.tmp';try{await writeFile(temporary,args.text,{mode:existing?.mode});await rename(temporary,file);}finally{await rm(temporary,{force:true});}const registered=await registerFile(ctx.app,file,projectKey(ctx),'text/plain');return {path:args.path,hash:digest(args.text),files:[registered]};}});
 registry.register({name:'files_patch',description:'Apply one exact text replacement to a file; reject missing or ambiguous matches.',input:z.object({path,expected_hash:z.string().regex(/^[a-f0-9]{64}$/i,'Read the existing file and use its returned SHA-256 hash'),find:z.string().min(1),replace:z.string()}).strict(),handler:async(args,ctx)=>{const file=await safePath(workspaceRoot(ctx),args.path);const text=await readFile(file,'utf8');if(digest(text)!==args.expected_hash)throw new ToolError('FILE_CONFLICT','File changed');if(text.split(args.find).length!==2)throw new ToolError('PATCH_NO_MATCH','The edit must match exactly once');const updated=text.replace(args.find,()=>args.replace);const temporary=file+'.'+randomUUID()+'.tmp';try{await writeFile(temporary,updated,{mode:(await stat(file)).mode});await rename(temporary,file);}finally{await rm(temporary,{force:true});}return {path:args.path,hash:digest(updated),files:[await registerFile(ctx.app,file,projectKey(ctx),'text/plain')]};}});
 registry.register({name:'files_search',description:'Search a bounded page of workspace text files. Continue with nextOffset and nextLineOffset whenever truncated is true; no match on one page does not establish absence.',input:z.object({query:z.string().min(1).max(500),path:path.default('.'),offset:z.number().int().min(0).default(0),line_offset:z.number().int().min(0).default(0)}).strict(),handler:async(args,ctx)=>{
  const root=workspaceRoot(ctx),start=await safePath(root,args.path),matches:any[]=[];
  let scanned=0,visited=0,truncated=false,nextOffset:number|null=null,nextLineOffset=0,stop=false;
  async function visit(dir:string){for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   ctx.signal.throwIfAborted();if(stop)return;
   if(['node_modules','.git','.skills'].includes(entry.name)||entry.isSymbolicLink())continue;
   const file=join(dir,entry.name);
   if(entry.isDirectory())await visit(file);
   else if(entry.isFile()){
    if(visited++<args.offset)continue;
    if(scanned>=300){truncated=true;nextOffset=args.offset+scanned;stop=true;return;}
    scanned++;if((await stat(file)).size>1024*1024)continue;
    const text=await readFile(file,'utf8');if(text.includes('\0'))continue;
    const lines=text.split('\n');
    for(let index=scanned===1?(args.line_offset??0):0;index<lines.length;index++){
     if(lines[index].toLowerCase().includes(args.query.toLowerCase()))matches.push({path:relative(root,file).replaceAll('\\','/'),line:index+1,text:lines[index].slice(0,500)});
     if(matches.length===100){truncated=true;nextOffset=args.offset+scanned-1;nextLineOffset=index+1;stop=true;return;}
    }
   }
  }}
  await visit(start);return {matches,scanned,truncated,nextOffset,nextLineOffset,continuation:truncated?'Continue with offset=nextOffset and line_offset=nextLineOffset, or narrow path.':null};
 }});
}
