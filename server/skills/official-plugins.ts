import {BUILTIN_HORIZON_APPS,BUILTIN_APP_MCP_DEFAULTS,collectPluginMcpCandidates} from './app-mcp-defaults.ts';
import {ecosystemEnabled,ecosystemManifest} from './ecosystem/sources.ts';
import {ecosystemPlugins,installEcosystemPlugin} from './ecosystem/plugins.ts';
import {installEcosystemPackage} from './ecosystem/packages.ts';
import {importPluginWorkflows} from './plugin-workflows.ts';
import {importPluginHooks} from './plugin-hooks.ts';
import {readFile} from 'node:fs/promises';import {join} from 'node:path';import JSZip from 'jszip';import {randomUUID} from 'node:crypto';
import type {AppContext} from '../app.ts';import type {FastifyInstance} from 'fastify';import {boundedDownload} from './repository.ts';import {installPlugin} from './plugins.ts';import {loadCatalog} from './catalog.ts';
const marketplace='https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/.claude-plugin/marketplace.json';
export function officialPluginEntries(manifest:any){if(!Array.isArray(manifest?.plugins)||manifest.plugins.length>2000)throw new Error('Invalid official marketplace');return manifest.plugins.map((p:any)=>{if(!/^[a-z0-9_-]+$/i.test(p.name)||typeof p.description!=='string')throw new Error('Invalid official plugin entry');return {id:p.name,name:p.displayName??p.name,slug:p.name,description:p.description,category:p.category,author:p.author,family:'Claude Plugins Official',source:p.source,selectedSkills:p.skills,screenshots:p.screenshots,sourceUrl:'https://github.com/anthropics/claude-plugins-official',homepage:p.homepage};});}
export async function officialPluginCatalog(app:AppContext,refresh=false){if(!refresh&&app.ephemeral.has('officialPlugins'))return app.ephemeral.get('officialPlugins');let manifest;if(!refresh){try{manifest=JSON.parse(await readFile(join(app.root,'skills/official-plugin-catalog.json'),'utf8'));}catch{}}if(!manifest)manifest=JSON.parse((await boundedDownload(marketplace,5*1024*1024)).toString('utf8'));const entries=officialPluginEntries(manifest);app.ephemeral.set('officialPlugins',entries);return entries;}
export function pluginSource(entry:any){let repo='anthropics/claude-plugins-official',ref='main',path='';if(typeof entry.source==='string'){path=entry.source.replace(/^\.\//,'');}else{const url=new URL(entry.source?.url);if(url.protocol!=='https:'||url.hostname!=='github.com'||url.username||url.password||!/^\/[\w.-]+\/[\w.-]+(?:\.git)?\/?$/.test(url.pathname))throw new Error('This official plugin needs a source adapter unavailable here');repo=url.pathname.replace(/^\/|\/$/g,'').replace(/\.git$/,'');ref=entry.source.sha??entry.source.ref??'main';path=entry.source.path??'';}if(path.split('/').some((p:string)=>p==='..')||path.includes('\\')||path.includes(':')||path.startsWith('/'))throw new Error('Invalid official plugin path');return {repo,ref,path:path.replace(/\/$/,'')};}
export async function installOfficialPlugin(app:AppContext,id:string,download:(url:string,limit:number)=>Promise<Buffer>=boundedDownload){const entries=await officialPluginCatalog(app);const entry=entries.find((p:any)=>p.id===id);if(!entry)throw new Error('Plugin is not in the official marketplace');const existing=app.store.list('plugins').find(p=>p.officialPluginId===id);if(existing)return existing;const source=pluginSource(entry);const data=await download('https://codeload.github.com/'+source.repo+'/zip/'+encodeURIComponent(source.ref),60*1024*1024);const zip=await JSZip.loadAsync(data);const names=Object.keys(zip.files);if(names.length>30000)throw new Error('Official repository contains too many files');const root=names[0].split('/')[0]+'/';const prefix=root+(source.path?source.path+'/':'');const files=Object.values(zip.files).filter(f=>!f.dir&&f.name.startsWith(prefix));const components:any[]=[];
 for(const [name,pattern] of [['Hooks',/^(?:hooks\/|hooks\.json)/],['Commands',/^commands\//],['Agents',/^agents\//]] as const)if(files.some(f=>pattern.test(f.name.slice(prefix.length))))components.push({name,status:'requires-adapter'});
 const skillFiles=files.filter(f=>/(^|\/)SKILL\.md$/i.test(f.name)&&(!entry.selectedSkills?.length||entry.selectedSkills.some((path:string)=>f.name.startsWith(prefix+path.replace(/^\.\//,'').replace(/\/$/,'')+'/'))));const skillPrefixes=skillFiles.map(f=>f.name.slice(0,-8));const pack=new JSZip();let size=0,count=0;
 pack.file('.claude-plugin/plugin.json',JSON.stringify({name:entry.slug,description:entry.description.slice(0,2000),repository:'https://github.com/'+source.repo}));
 for(let i=0;i<skillPrefixes.length;i++){const folder=skillPrefixes[i];for(const f of files.filter(f=>f.name.startsWith(folder))){const relative=f.name.slice(folder.length);if(f.name!==(f as any).unsafeOriginalName||relative.includes('\\')||relative.includes(':')||relative.split('/').includes('..')||((Number(f.unixPermissions)&0o170000)===0o120000))throw new Error('Unsafe plugin resource');if(++count>2000||(f as any)._data?.uncompressedSize>10*1024*1024)throw new Error('Plugin skill package exceeds resource limits');const bytes=await f.async('nodebuffer');size+=bytes.length;if(size>20*1024*1024)throw new Error('Plugin skill package exceeds resource limits');pack.file('skills/skill-'+i+'/'+relative,bytes);}}
 const {candidates,adapterNames}=await collectPluginMcpCandidates(async rel=>{const f=zip.file(prefix+rel);if(!f||(f as any)._data?.uncompressedSize>100000)return undefined;return f.async('string');},[entry.slug,entry.id,entry.name]);
 for(const name of adapterNames)components.push({name:'MCP '+name,status:'requires-adapter'});
 const hasHooks=!!zip.file(prefix+'hooks/hooks.json')||!!zip.file(prefix+'hooks.json');if(!skillFiles.length&&!candidates.length&&!hasHooks&&!files.some(file=>/^(commands|agents)\/[^/]+\.md$/i.test(file.name.slice(prefix.length))))throw new Error('This plugin requires its original host runtime (hooks, commands, agents or local MCP). No compatible skill or HTTP connector can be installed yet.');
 let plugin:any=skillFiles.length?await installPlugin(app,await pack.generateAsync({type:'nodebuffer'})):{id:randomUUID(),name:entry.name,skillIds:[],installedAt:new Date().toISOString()};const connectorIds=[];for(const candidate of candidates){const shared=app.connectors?.list().find(c=>c.url===candidate.url);if(shared){connectorIds.push(shared.id);continue;}const connector=await app.connectors?.save({name:entry.name+' · '+candidate.name,url:candidate.url,authMode:candidate.authMode,headers:candidate.headers});if(connector){app.store.put('mcp',{...app.store.get('mcp',connector.id),id:connector.id,pluginId:plugin.id});connectorIds.push(connector.id);components.push({name:'MCP '+candidate.name,status:'authorization-required'});}}
 const workflows=await importPluginWorkflows(app,zip,prefix,plugin.id,entry.name);plugin.skillIds=[...(plugin.skillIds??[]),...workflows.skillIds];
 if(id==='claude-code-setup'||id==='skill-creator'){
  const eco=await ecosystemManifest(app.root);
  for(const pkg of (eco?.packages??[])){
   if((pkg.sourceId==='anthropic-skills'||pkg.repository==='anthropics/skills')&&pkg.license?.decision==='allowed'&&!pkg.duplicateOf){
    await installEcosystemPackage(app,pkg).catch(()=>{});
    if(!plugin.skillIds.includes(pkg.id))plugin.skillIds.push(pkg.id);
   }
  }
 }
 const importedHooks=await importPluginHooks(app,zip,prefix,plugin.id);if(importedHooks.length){const component=components.find(item=>item.name==='Hooks');if(component)component.status='configure-in-lifecycle';else components.push({name:'Hooks',status:'configure-in-lifecycle'});}plugin=app.store.put('plugins',{...plugin,name:entry.name,description:entry.description,officialPluginId:id,repository:'anthropics/claude-plugins-official',sourceUrl:'https://github.com/'+source.repo,sourceRevision:source.ref,components,connectorIds,enabled:skillFiles.length>0||importedHooks.length>0||workflows.skillIds.length>0||workflows.agentIds.length>0||connectorIds.length>0,hookIds:importedHooks.map(hook=>hook.id),agentTemplateIds:workflows.agentIds,kind:'official'});await loadCatalog(app);return plugin;
}
export async function installBuiltinHorizonApp(app:AppContext,id:string){
 const entry=BUILTIN_HORIZON_APPS.find(item=>item.id===id);
 if(!entry)throw new Error('Built-in app not found');
 const existing=app.store.list('plugins').find(p=>p.officialPluginId===id);
 if(existing)return existing;
 const candidate=BUILTIN_APP_MCP_DEFAULTS[entry.slug];
 const pluginId=randomUUID();
 const connectorIds:string[]=[];
 const components:any[]=[];
 if(candidate){
  const shared=app.connectors?.list().find(c=>c.url===candidate.url);
  if(shared){
   connectorIds.push(shared.id);
  }else{
   const connector=await app.connectors?.save({name:entry.name,url:candidate.url,authMode:candidate.authMode,headers:candidate.headers,pluginId});
   if(connector){
    connectorIds.push(connector.id);
    components.push({name:'MCP '+candidate.name,status:'authorization-required'});
   }
  }
 }
 return app.store.put('plugins',{
  id:pluginId,
  name:entry.name,
  description:entry.description,
  officialPluginId:id,
  sourceUrl:entry.homepage,
  enabled:true,
  skillIds:[],
  connectorIds,
  components,
  kind:'official'
 });
}
async function fetchPreviewToolsForUrl(url:string,cache:Map<string,any>){
 const cached=cache.get(url);
 if(cached&&Date.now()-cached.ts<10*60_000)return cached.value;
 const ac=new AbortController();
 const timer=setTimeout(()=>ac.abort(),5000);
 try{
  const headers={'content-type':'application/json','accept':'application/json, text/event-stream'};
  const res=await fetch(url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}}),signal:ac.signal});
  if(!res.ok){
   const val={authRequired:res.status===401||res.status===403,tools:[]};
   cache.set(url,{ts:Date.now(),value:val});
   return val;
  }
  const text=await res.text();
  let parsed:any=null;
  try{parsed=JSON.parse(text);}catch{
   for(const line of text.split('\n')){
    if(line.startsWith('data:')){try{parsed=JSON.parse(line.slice(5).trim());break;}catch{}}
   }
  }
  const list=Array.isArray(parsed?.result?.tools)?parsed.result.tools:[];
  const val={authRequired:false,tools:list.map((t:any)=>({name:String(t.name??''),description:String(t.description??t.annotations?.title??t.name??'')}))};
  cache.set(url,{ts:Date.now(),value:val});
  return val;
 }catch{
  return {authRequired:true,tools:[]};
 }finally{clearTimeout(timer);}
}

export function registerOfficialPluginRoutes(app:FastifyInstance,context:AppContext){app.get('/api/plugins/catalog',async()=>{const installed=new Map(context.store.list('plugins').filter(p=>p.officialPluginId).map(p=>[p.officialPluginId,p]));const builtins=BUILTIN_HORIZON_APPS.map(item=>({...item,installed:installed.has(item.id),installation:installed.get(item.id)}));return {plugins:[...builtins,...(await ecosystemEnabled(context)?await ecosystemPlugins(context):[]),...(await officialPluginCatalog(context)).map((item:any)=>({...item,installed:installed.has(item.id),installation:installed.get(item.id)}))]};});app.post('/api/plugins/catalog/refresh',async()=>({plugins:(await officialPluginCatalog(context,true)).length}));app.post('/api/plugins/catalog/preview-tools',async(request:any)=>{
 const keys=Array.isArray(request.body?.keys)?request.body.keys.filter((k:any)=>typeof k==='string').slice(0,40):[];
 const normalizedKeys=keys.map((k:string)=>k.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''));
 const cache:Map<string,any>=context.ephemeral.get('mcpToolPreviewCache')??new Map();
 context.ephemeral.set('mcpToolPreviewCache',cache);
 const seenUrls=new Set<string>();
 const targets:{key:string;appName:string;url:string;authMode:string}[]=[];
 for(const k of normalizedKeys){
  const preset=BUILTIN_APP_MCP_DEFAULTS[k];
  if(preset&&!seenUrls.has(preset.url)){
   seenUrls.add(preset.url);
   targets.push({key:k,appName:preset.name,url:preset.url,authMode:preset.authMode});
  }
 }
 const groups=await Promise.all(targets.map(async t=>{
  const data=await fetchPreviewToolsForUrl(t.url,cache);
  return {key:t.key,appName:t.appName,url:t.url,authMode:t.authMode,...data};
 }));

 // Also collect bundled skills for these app keys (from ecosystem manifest + official catalog modules)
 const eco=await ecosystemManifest(context.root);
 const pkgById=new Map((eco?.packages??[]).map(p=>[p.id,p]));
 const previewSkills:any[]=[];
 const seenSkillNames=new Set<string>();
 const pushSkill=(id:string,name:string,description:string,appKey:string,appName:string)=>{
  const low=name.trim().toLowerCase();
  if(!low||seenSkillNames.has(low))return;
  seenSkillNames.add(low);
  previewSkills.push({id,name,description,appKey,appName});
 };

 const hasClaudeKey=normalizedKeys.some((k:string)=>k==='claude-code-setup'||k==='skill-creator'||k.startsWith('claude-')||k==='frontend-design'||k==='code-review');
 if(hasClaudeKey){
  for(const pkg of (eco?.packages??[])){
   if((pkg.sourceId==='anthropic-skills'||pkg.repository==='anthropics/skills')&&!pkg.duplicateOf){
    pushSkill(pkg.id,pkg.name,pkg.description,'claude','Claude Skills');
   }
  }
 }

 const keySet=new Set(normalizedKeys);
 for(const ep of (eco?.plugins??[])){
  const slug=ep.id.split('/').pop()?.toLowerCase().replace(/[^a-z0-9]+/g,'-')??'';
  const epName=ep.name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  if(!keySet.has(slug)&&!keySet.has(epName))continue;
  for(const sid of ep.skillIds??[]){
   const pkg=pkgById.get(sid);
   if(pkg)pushSkill(pkg.id,pkg.name,pkg.description,slug,ep.name);
  }
 }

 const off=await officialPluginCatalog(context);
 for(const op of off){
  const slug=String(op.slug??op.id??'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  if(!keySet.has(slug))continue;
  pushSkill('official:'+slug,op.name,op.description,slug,op.name);
 }

 return {groups,previewSkills};
});app.post('/api/plugins/catalog/:id/install',async(request:any)=>request.params.id.startsWith('horizon:')?installBuiltinHorizonApp(context,request.params.id):request.params.id.startsWith('github:')?installEcosystemPlugin(context,request.params.id):installOfficialPlugin(context,request.params.id));app.post('/api/plugins/:id/connector',async(request:any)=>{const plugin=context.store.get('plugins',request.params.id);if(!plugin)throw new Error('App is not installed');const saved=await context.connectors?.save({...request.body,pluginId:plugin.id});if(saved){const connectorIds=[...new Set([...(plugin.connectorIds??[]),saved.id])];context.store.put('plugins',{...plugin,connectorIds,enabled:true});}return saved;});}
