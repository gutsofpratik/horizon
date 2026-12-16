import type {FastifyInstance} from 'fastify';import type {AppContext} from '../app.ts';
import {readFile,readdir,mkdir,writeFile,rename,rm} from 'node:fs/promises';import {join,dirname} from 'node:path';import {randomUUID} from 'node:crypto';import {z} from 'zod';import JSZip from 'jszip';
import {readSkill,loadCatalog,publicSkill} from './catalog.ts';import {digest,safePath} from '../tools/files.ts';
async function resources(root:string){const files:{path:string;bytes:Buffer}[]=[];let total=0;async function visit(path=''){for(const entry of await readdir(await safePath(root,path||'.'),{withFileTypes:true})){if(entry.isSymbolicLink())continue;const relative=path?path+'/'+entry.name:entry.name;if(relative.split('/').length>24||files.length>=4096)throw new Error('Skill package has too many resources');if(entry.isDirectory())await visit(relative);else if(entry.isFile()){const bytes=await readFile(await safePath(root,relative));total+=bytes.length;if(bytes.length>10*1024*1024||total>30*1024*1024)throw new Error('Skill package exceeds resource limits');files.push({path:relative,bytes});}}}await visit();return files;}
async function skillResources(skill:any){if(!skill.package)return resources(skill.resourceRoot);const manifest=skill.package.files;if(!Array.isArray(manifest)||manifest.length>4096||manifest.reduce((n:any,f:any)=>n+f.bytes,0)>30*1024*1024)throw Error('Skill package exceeds resource limits');const files:{path:string;bytes:Buffer}[]=[];for(const file of manifest){const bytes=await readFile(await safePath(skill.resourceRoot,file.path));if(bytes.length!==file.bytes||digest(bytes)!==file.sha256)throw Error('Skill resource integrity mismatch: '+file.path);files.push({path:file.path,bytes});}return files;}
export function registerSkillManagement(app:FastifyInstance,context:AppContext){
 app.get('/api/skills/:id/resources',async(request:any)=>{const skill=await readSkill(context,request.params.id);if(!skill.instructions)return {files:[]};const files=await skillResources(skill);return {files:files.map(file=>({path:file.path,bytes:file.bytes.length,text:/\.(md|txt|json|yaml|yml|py|js|mjs|ts|sh|html|css)$/i.test(file.path)?file.bytes.toString('utf8').slice(0,100000):undefined}))};});
 app.patch('/api/skills/:id/enabled',async(request:any)=>{const {enabled}=z.object({enabled:z.boolean()}).strict().parse(request.body);const skill=await readSkill(context,request.params.id);const installation=context.store.get('skill_installations',skill.id)??{id:skill.id,installed:skill.installed,version:skill.version};context.store.put('skill_installations',{...installation,enabled});await loadCatalog(context);return {id:skill.id,enabled};});
 app.get('/api/skills/:id/export',async(request:any,reply)=>{const skill=await readSkill(context,request.params.id);if(!skill.instructions)throw new Error('This indexed skill has no available package to export');const root=skill.name.replace(/[^a-z0-9_-]/gi,'_')||skill.id;const zip=new JSZip();for(const file of await skillResources(skill))zip.file(root+'/'+file.path,file.bytes);reply.header('Content-Type','application/zip').header('Content-Disposition',`attachment; filename="${root}.zip"`);return reply.send(await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));});
 const revisions=(skillId:string)=>{
  const rows=context.store.db.prepare("SELECT json_remove(payload,'$.files','$.instructions') AS entry FROM entities WHERE bucket='skill_revisions' AND json_extract(payload,'$.skillId')=? ORDER BY updated_at DESC,rowid DESC").all(skillId);
  return rows.map(row=>JSON.parse(String(row.entry)));
 };
 const editable=(id:string)=>{
  const skill=context.store.get('skills',id);
  if(!skill||skill.pluginId||skill.repository)throw new Error('This skill is view-only; duplicate it to edit a personal copy.');
  return skill;
 };
 const bodySchema=z.object({
  name:z.string().min(1).max(100),description:z.string().min(1).max(2000),instructions:z.string().min(1).max(100000),
  expected_version:z.string().min(1),
  files:z.array(z.object({path:z.string().min(1).max(300),text:z.string().max(2000000)}).strict()).max(100).default([]),
 }).strict();
 const author=async(id:string,expected:string,change:(previous:any,files:Map<string,Buffer>)=>{name:string;description:string;instructions:string})=>{
  const key='skill-authoring:'+id;
  if(context.ephemeral.has(key))throw new Error('Skill edit is already in progress; reload before retrying.');
  context.ephemeral.set(key,true);
  try{
   const previous=editable(id);
   if(expected!==previous.version)throw new Error('Skill changed; reload its current version before editing.');
   const root=await safePath(join(context.dataDirectory,'skills'),id);
   const snapshot=await resources(root);
   const files=new Map(snapshot.map(file=>[file.path,file.bytes]));
   const revised=change(previous,files);
   files.set('SKILL.md',Buffer.from(revised.instructions));
   const staging=join(dirname(root),'.edit-'+randomUUID()),backup=join(dirname(root),'.backup-'+randomUUID());
   let moved=false,published=false,committed=false;
   await mkdir(staging);
   try{
    for(const [path,bytes] of files){const target=await safePath(staging,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes);}
    const current=await resources(staging);
    const manifest=(entries:typeof snapshot)=>entries.map(file=>({path:file.path,hash:digest(file.bytes),bytes:file.bytes.length}));
    const attributes=manifest(current).sort((a,b)=>a.path.localeCompare(b.path));
    const version=digest(JSON.stringify(attributes)+randomUUID());
    if(context.store.get('skills',id)?.version!==previous.version)throw new Error('Skill changed; reload its current version before editing.');
    await rename(root,backup);moved=true;
    await rename(staging,root);published=true;
    context.store.transaction(()=>{
     const size=snapshot.reduce((sum,file)=>sum+file.bytes.length,0);
     context.store.put('skill_revisions',{id:randomUUID(),skillId:id,name:previous.name,description:previous.description,instructions:previous.instructions,version:previous.version,bytes:size,manifest:manifest(snapshot),
      files:snapshot.map(file=>({path:file.path,content:file.bytes.toString('base64')})),
     });
     context.store.put('skills',{...previous,...revised,version});
     let remaining=60*1024*1024;
     for(const [index,revision] of revisions(id).entries()){
      remaining-=revision.bytes;
      if(index>=8||remaining<0)context.store.delete('skill_revisions',revision.id);
     }
    });
    committed=true;
   }finally{
    if(moved&&!committed){
     if(published)await rename(root,staging);
     await rename(backup,root);
    }
    if(committed)await rm(backup,{recursive:true,force:true}).catch(error=>context.ephemeral.set('skillCleanupError',String(error.message)));
    await rm(staging,{recursive:true,force:true});
   }
   await loadCatalog(context);
   return publicSkill(await readSkill(context,id));
  }finally{context.ephemeral.delete(key);}
 };
 app.put<{Params:{id:string}}>('/api/skills/:id',async request=>{
  const body=bodySchema.parse(request.body);
  return author(request.params.id,body.expected_version,(_previous,files)=>{
   for(const file of body.files){
    const path=file.path.replaceAll('\\','/');
    if(path.toLowerCase()==='skill.md'||path.split('/').some(part=>!part||/[. ]$/.test(part)||/[<>:"|?*\x00-\x1f]/.test(part)))throw new Error('Use a relative resource path. Edit SKILL.md in the instructions field.');
    const existing=[...files.keys()].find(name=>name.toLowerCase()===path.toLowerCase());
    files.set(existing??path,Buffer.from(file.text));
   }
   const instructions='---\nname: '+JSON.stringify(body.name)+'\ndescription: '+JSON.stringify(body.description)+'\n---\n\n'+body.instructions.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/,'');
   return {name:body.name,description:body.description,instructions};
  });
 });
 app.get<{Params:{id:string}}>('/api/skills/:id/revisions',request=>{
  const skill=editable(request.params.id);
  return {current:skill.version,revisions:revisions(skill.id)};
 });
 app.get<{Params:{id:string;revision:string}}>('/api/skills/:id/revisions/:revision',async(request,reply)=>{
  const skill=editable(request.params.id);
  const entry=context.store.get('skill_revisions',request.params.revision);
  if(entry?.skillId!==skill.id)return reply.code(404).send({error:'Revision unavailable'});
  const current=new Map((await resources(await safePath(join(context.dataDirectory,'skills'),skill.id))).map(file=>[file.path,digest(file.bytes)]));
  const previous=new Map<string,string>(entry.manifest.map((file:any)=>[file.path,file.hash]));
  const changes=[...new Set([...current.keys(),...previous.keys()])].filter(path=>current.get(path)!==previous.get(path)).map(path=>({
   path,state:!previous.has(path)?'Added since this revision':!current.has(path)?'Removed since this revision':'Changed',
  }));
  return {previous:entry.instructions,current:skill.instructions,changes,version:skill.version};
 });
 app.post<{Params:{id:string;revision:string}}>('/api/skills/:id/revisions/:revision/restore',async(request,reply)=>{
  const entry=context.store.get('skill_revisions',request.params.revision);
  if(entry?.skillId!==request.params.id)return reply.code(404).send({error:'Revision unavailable'});
  const {expected_version}=z.object({expected_version:z.string().min(1)}).strict().parse(request.body);
  return author(request.params.id,expected_version,(_previous,files)=>{
   files.clear();for(const file of entry.files)files.set(file.path,Buffer.from(file.content,'base64'));
   return {name:entry.name,description:entry.description,instructions:entry.instructions};
  });
 });
 app.post('/api/skills/:id/duplicate',async(request:any)=>{const original=await readSkill(context,request.params.id);if(!original.instructions)throw new Error('Source package is unavailable');const id=randomUUID();const root=join(context.dataDirectory,'skills',id);await mkdir(root,{recursive:true});for(const file of await skillResources(original)){const path=await safePath(root,file.path);await mkdir(dirname(path),{recursive:true});await writeFile(path,file.bytes);}const name=original.name+'-copy';const instructions='---\nname: '+JSON.stringify(name)+'\ndescription: '+JSON.stringify(original.description)+'\n---\n\n'+original.instructions.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/,'');await writeFile(join(root,'SKILL.md'),instructions);const skill=context.store.put('skills',{id,name,description:original.description,instructions,version:digest(instructions),copiedFrom:original.id,license:original.license});await loadCatalog(context);return publicSkill(await readSkill(context,skill.id));});
}
