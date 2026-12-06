import type {AppContext} from '../../app.ts';
import {ecosystemManifest} from './sources.ts';
import {installEcosystemPackage} from './packages.ts';
import {boundedDownload} from '../repository.ts';
import {collectPluginMcpCandidates} from '../app-mcp-defaults.ts';

function pluginIconUrl(plugin:any){
 const logo=(plugin.manifest?.interface as any)?.logo||(plugin.manifest?.interface as any)?.composerIcon;
 if(typeof logo!=='string'||!plugin.repository||!plugin.revision)return undefined;
 const rel=logo.replace(/^\.\//,'');
 const base=plugin.sourcePath?plugin.sourcePath.replace(/\/$/,'')+'/':'';
 return `https://raw.githubusercontent.com/${plugin.repository}/${plugin.revision}/${base}${rel}`;
}

export async function ecosystemPlugins(app:AppContext){
 const manifest=await ecosystemManifest(app.root);
 return (manifest?.plugins??[]).map(plugin=>{
  const installation=app.store.list('plugins').find(p=>p.ecosystemPluginId===plugin.id);
  const homepage=plugin.manifest?.homepage||(plugin.manifest?.interface as any)?.websiteURL;
  return {
   ...plugin,
   homepage,
   iconUrl:pluginIconUrl(plugin),
   sourceUrl:'https://github.com/'+plugin.repository+'/tree/'+plugin.revision+'/'+plugin.sourcePath,
   installed:!!installation,
   installation,
   available:plugin.license.decision==='allowed',
   category:String((plugin.manifest.interface as any)?.category??'Workflows'),
   author:plugin.manifest.author
  };
 });
}

export async function installEcosystemPlugin(app:AppContext,id:string){
 const manifest=await ecosystemManifest(app.root),plugin=manifest?.plugins?.find(p=>p.id===id);
 if(!plugin)throw Error('Pinned plugin not found');
 if(plugin.license.decision!=='allowed')throw Error(plugin.license.reason??'Plugin distribution terms require review');
 const existing=app.store.list('plugins').find(p=>p.ecosystemPluginId===id);
 if(existing)return existing;
 const skills=plugin.skillIds.map(id=>manifest!.packages.find(p=>p.id===id)!).filter(p=>p.license.decision==='allowed'&&!p.duplicateOf);
 const base=plugin.sourcePath?plugin.sourcePath.replace(/\/$/,'')+'/':'';
 const {candidates,adapterNames}=await collectPluginMcpCandidates(async rel=>{
  if(rel==='.claude-plugin/plugin.json')return JSON.stringify(plugin.manifest);
  if(rel==='.mcp.json'&&!plugin.manifest?.mcpServers)return undefined;
  const target=rel==='.mcp.json'&&typeof plugin.manifest?.mcpServers==='string'?plugin.manifest.mcpServers.replace(/^\.\//,''):rel;
  try{
   const buf=await boundedDownload(`https://raw.githubusercontent.com/${plugin.repository}/${plugin.revision}/${base}${target}`,100*1024);
   return buf.toString('utf8');
  }catch{return undefined;}
 },[id.split('/').pop()??'',plugin.name]);
 const hasConnectorApp=Boolean(candidates.length||plugin.manifest?.mcpServers||plugin.manifest?.apps);
 if(!skills.length&&!candidates.length&&!hasConnectorApp)throw Error('This plugin has no independently permitted skill components; its host integration must be configured separately');
 const before=new Map(skills.map(p=>[p.id,app.store.get('skill_installations',p.id)]));
 const completed:string[]=[];
 try{
  for(const pkg of skills){await installEcosystemPackage(app,pkg);completed.push(pkg.id);}
  const connectorIds:string[]=[];
  const attachedComponents=[
   ...plugin.components.filter(c=>c.name!=='MCP connection'&&c.name!=='Host app connection').map(c=>c.name==='Skills'&&skills.length?{...c,status:'installed'}:c),
   ...adapterNames.map(name=>({name:'MCP '+name,status:'requires-adapter'}))
  ];
  for(const candidate of candidates){
   const shared=app.connectors?.list().find(c=>c.url===candidate.url);
   if(shared){connectorIds.push(shared.id);continue;}
   const connector=await app.connectors?.save({name:plugin.name+' · '+candidate.name,url:candidate.url,authMode:candidate.authMode,headers:candidate.headers,pluginId:id});
   if(connector){
    connectorIds.push(connector.id);
    attachedComponents.push({name:'MCP '+candidate.name,status:'authorization-required'});
   }
  }
  return app.store.put('plugins',{
   id,
   ecosystemPluginId:id,
   officialPluginId:id,
   name:plugin.name,
   description:plugin.description,
   repository:plugin.repository,
   sourceRevision:plugin.revision,
   sourceUrl:'https://github.com/'+plugin.repository+'/tree/'+plugin.revision+'/'+plugin.sourcePath,
   enabled:true,
   skillIds:skills.map(p=>p.id),
   connectorIds,
   components:attachedComponents,
   kind:'upstream',
   license:plugin.license.label
  });
 }catch(error){
  for(const id of completed){const record=before.get(id);if(record)app.store.put('skill_installations',record);else app.store.delete('skill_installations',id);}
  throw error;
 }
}
