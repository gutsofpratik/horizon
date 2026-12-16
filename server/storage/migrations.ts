import {processIdentity} from '../runtime/process-supervisor.ts';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,chmod,writeFile,readFile,copyFile,rename,stat,open,lstat,unlink} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {syncMessageIndex} from './message-index.ts';
async function hash(path:string){const digest=createHash('sha256');for await(const bytes of createReadStream(path))digest.update(bytes);return digest.digest('hex');}
function idle(context:AppContext){if([...context.ephemeral.get('agent')?.states.values()??[]].some((r:any)=>r.status==='running')||context.store.list('teams').some(t=>t.status==='running')||context.store.list('engine_sessions').some(s=>['dispatching','running'].includes(s.status)))throw new Error('Pause active work before preparing a migration or rollback');}
/** Preparation is explicit and never overwrites the original application database. */
export function registerMigrations(app:FastifyInstance,context:AppContext){
 const marker=join(context.dataDirectory,'pending-rollback.json');
 const checked=new Map<string,{signature:string;verified:boolean}>();
 const backupFor=(id:string)=>join(context.dataDirectory,'backups',id);
 const getBackup=(id:string)=>{
  const record=context.store.get('ecosystem_migrations',z.uuid().parse(id));
  if(!record)throw Object.assign(new Error('Database backup not found'),{statusCode:404});
  return record;
 };
 const info=async(id:string)=>{
  const path=join(backupFor(id),'state.sqlite');
  const stat=await lstat(path).catch(()=>undefined);
  if(!stat?.isFile()||stat.isSymbolicLink())return {path,available:false,signature:'missing'};
  return {path,available:true,bytes:stat.size,signature:[stat.size,stat.mtimeMs,stat.ctimeMs].join(':')};
 };
 const verify=async(record:any)=>{
  const file=await info(record.id);
  if(!file.available)return false;
  const verified=await hash(file.path)===record.sha256&&(await info(record.id)).signature===file.signature;
  checked.set(record.id,{signature:file.signature,verified});
  return verified;
 };
 app.get('/api/database-backups',async()=>{
  const pending=await readFile(marker,'utf8').then(value=>JSON.parse(value)).catch(error=>{
   if((error as NodeJS.ErrnoException).code==='ENOENT')return null;
   throw error;
  });
  const backups=await Promise.all(context.store.list('ecosystem_migrations').filter(record=>z.uuid().safeParse(record.id).success).map(async record=>{
   const file=await info(record.id),last=checked.get(record.id);
   return {id:record.id,createdAt:record.createdAt,location:file.path,bytes:file.bytes,
    integrity:!file.available?'missing':last?.signature===file.signature?(last.verified?'verified':'changed'):'unchecked'};
  }));
  let activeWork=false;try{idle(context);}catch{activeWork=true;}
  return {backups,pending:pending?{id:pending.id}:null,activeWork};
 });
 app.post<{Params:{id:string}}>('/api/database-backups/:id/verify',async request=>({verified:await verify(getBackup(request.params.id))}));
 app.get<{Params:{id:string;part:string}}>('/api/database-backups/:id/download/:part',async(request,reply)=>{
  const record=getBackup(request.params.id),part=z.enum(['database','manifest']).parse(request.params.part);
  const filename=part==='database'?'state.sqlite':'manifest.json';
  const path=join(backupFor(record.id),filename),file=await lstat(path);
  if(!file.isFile()||file.isSymbolicLink())return reply.code(404).send({error:'Backup file is unavailable'});
  return reply.header('Cache-Control','no-store').header('X-Content-Type-Options','nosniff').header('Content-Type','application/octet-stream')
   .header('Content-Disposition','attachment; filename="horizon-'+record.id+'-'+filename+'"').send(createReadStream(path));
 });
 app.delete('/api/database-backups/pending',async()=>{
  await unlink(marker).catch(error=>{if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;});
  return {cancelled:true};
 });
 app.get('/api/migrations',()=>({migrations:context.store.list('ecosystem_migrations'),cutoverReady:false,reason:'Engine cutover requires approval parity and consolidated migration verification. Preparation does not change a conversation runtime.'}));
 app.post('/api/migrations/prepare',async()=>{idle(context);const id=randomUUID(),directory=join(context.dataDirectory,'backups',id);await mkdir(directory,{recursive:true,mode:0o700});const file=join(directory,'state.sqlite');context.store.db.prepare('VACUUM INTO ?').run(file);await chmod(file,0o600);const sha256=await hash(file),manifest={id,version:1,sha256,createdAt:new Date().toISOString(),originalsPreserved:true,filesystemRollback:false};await writeFile(join(directory,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});return context.store.put('ecosystem_migrations',{...manifest,status:'prepared',normalizedConversations:[],failures:[]});});
 app.post('/api/migrations/:id/normalize',async(request:any)=>{idle(context);const id=z.string().uuid().parse(request.params.id);let record=context.store.get('ecosystem_migrations',id);if(!record)throw new Error('Prepare a backup first');const file=join(context.dataDirectory,'backups',id,'state.sqlite');if(await hash(file)!==record.sha256)throw new Error('Migration backup integrity check failed');const completed=new Set<string>(record.normalizedConversations??[]);for(const summary of context.store.list('conversations',true)){if(completed.has(summary.id))continue;const chat=context.store.get('conversations',summary.id)!;const messages=chat.messages??[],ids=new Set<string>();for(const message of messages){if(typeof message.id!=='string'||ids.has(message.id))throw new Error('Conversation '+chat.id+' contains missing or duplicate IDs. Migration stopped without deleting any source records.');ids.add(message.id);}context.store.db.exec('BEGIN IMMEDIATE');try{syncMessageIndex(context.store.db,chat);context.store.db.exec('COMMIT');}catch(error){context.store.db.exec('ROLLBACK');throw error;}completed.add(chat.id);record=context.store.put('ecosystem_migrations',{...record,status:'normalizing',normalizedConversations:[...completed]});await new Promise<void>(resolve=>setImmediate(resolve));}return context.store.put('ecosystem_migrations',{...record,status:'normalized_projection',cutover:false,completedAt:new Date().toISOString()});});
 app.post('/api/migrations/:id/prepare-rollback',async(request:any)=>{idle(context);const id=z.string().uuid().parse(request.params.id),record=context.store.get('ecosystem_migrations',id);if(!record)throw new Error('Backup not found');if(!await verify(record))throw new Error('Backup integrity check failed');idle(context);await writeFile(marker,JSON.stringify({id,sha256:record.sha256,operationId:randomUUID()}),{flag:'wx',mode:0o600});return {prepared:true,requiresFullQuitAndRestart:true,warning:'Only the application database will be restored. Filesystem changes and external actions are not undone.'};});
}
async function exists(path:string){
 try{await stat(path);return true;}catch(error){
  if((error as NodeJS.ErrnoException).code==='ENOENT')return false;
  throw error;
 }
}

/** Executed before opening SQLite, only after an explicit authenticated rollback preparation. */
export async function applyPendingRollback(directory:string){
 const marker=join(directory,'pending-rollback.json');
 let input:unknown;
 try{input=JSON.parse(await readFile(marker,'utf8'));}catch(error){
  if((error as NodeJS.ErrnoException).code==='ENOENT')return;
  throw error;
 }
 let host:any;
 try{host=JSON.parse(await readFile(join(directory,'processes','host','processes.json'),'utf8')).host;}catch(error){
  if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
 }
 if(host?.identity&&host.pid!==process.pid&&await processIdentity(host.pid)===host.identity)throw new Error('Fully quit the existing Horizon host before applying rollback');

 const {id,sha256,operationId}=z.object({id:z.string().uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/),operationId:z.string().uuid().optional()}).strict().parse(input);
 const backup=join(directory,'backups',id,'state.sqlite');
 const quarantine=join(directory,'backups','before-rollback-'+(operationId??id));
 const staged=join(quarantine,'replacement.sqlite');
 const preserved=join(quarantine,'original-preserved');
 const active=join(directory,'state.sqlite');

 try{
  await mkdir(quarantine,{recursive:true,mode:0o700});
  if(!await exists(preserved)){
   // Keep the verified copy ready while preserving the old database and sidecars.
   if(!await exists(staged)||await hash(staged)!==sha256){
    await copyFile(backup,staged);
    await chmod(staged,0o600);
   }
   if(await hash(staged)!==sha256)throw new Error('Requested rollback backup failed its integrity check');
   const check=new DatabaseSync(staged,{readOnly:true});
   try{
    const result=check.prepare('PRAGMA quick_check').all();
    if(result.length!==1||Object.values(result[0])[0]!=='ok')throw new Error('Requested rollback backup failed the SQLite integrity check');
   }finally{check.close();}
   const ready=await open(staged,'r+');
   try{await ready.sync();}finally{await ready.close();}
   for(const suffix of ['','-wal','-shm']){
    const original=active+suffix,saved=join(quarantine,'state.sqlite'+suffix);
    if(!await exists(original))continue;
    if(await exists(saved))throw new Error('Both original and archived database files exist. Horizon needs a single database owner during recovery');
    await rename(original,saved);
   }
   await writeFile(preserved,'',{flag:'wx',mode:0o600});
  }
  if(await exists(staged)){
   if(await exists(active))throw new Error('A database appeared in the active directory during recovery');
   if(await hash(staged)!==sha256)throw new Error('Prepared replacement failed its integrity check');
   await rename(staged,active);
  }
  if(!await exists(active)||await hash(active)!==sha256)throw new Error('The restored database failed its integrity check');
  await rename(marker,join(quarantine,'applied-rollback.json'));
 }catch(error){
  throw new Error('Horizon could not finish restoring the database. The restore remains pending. Recovery files: '+quarantine,{cause:error});
 }
}
