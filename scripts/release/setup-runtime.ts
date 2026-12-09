import {DocumentRuntime} from '../../server/runtime/documents.ts';
import {OfficeRuntime} from '../../server/runtime/office.ts';
import {resolve,join} from 'node:path';
import {EngineEnvironment} from '../../server/models/engines.ts';
import {WindowsObscura} from '../../server/search/windows-obscura.ts';
import {WindowsSearxng} from '../../server/search/windows-searxng.ts';
const root=process.cwd();
process.env.OPENCLAUDE_DATA_DIR??=join(process.env.LOCALAPPDATA??root,'OpenClaude','data');
process.env.OPENCLAUDE_BUNDLED_PYTHON??=resolve('python');
const search=process.argv.includes('--search-only');
if(!search&&!process.argv.includes('--documents-only')){
 const environment=new EngineEnvironment(root);
 const runtime=await environment.ensure('llama.cpp',process.argv.includes('--cpu')?'cpu':'auto');
 console.log('Horizon inference runtime ready: '+runtime);
}
if(search){
 const context={root,dataDirectory:process.env.OPENCLAUDE_DATA_DIR,ephemeral:new Map()} as any;
 const signal=AbortSignal.timeout(300_000);
 const services=[
  ['SearXNG',()=>new WindowsSearxng(context,signal).prepare()],
  ...(process.arch==='x64'?[['Obscura',()=>new WindowsObscura(context,signal).prepare()] as const]:[])
 ] as const;
 const results=await Promise.allSettled(services.map(async([name,prepare])=>{
  await prepare();
  console.log('Horizon '+name+' runtime ready.');
 }));
 const failures=results.flatMap((result,index)=>result.status==='rejected'?[services[index][0]+': '+String(result.reason)]:[]);
 if(failures.length)throw new Error(failures.join('\n'));
}
if(!search&&!process.argv.includes('--inference-only')){
 const context={root,dataDirectory:process.env.OPENCLAUDE_DATA_DIR,ephemeral:new Map()} as any;
 const office=new OfficeRuntime(context);
 const documents=new DocumentRuntime(context);
 try{
  await office.prepare();console.log('Horizon OfficeCLI runtime ready.');
  await documents.prepare();console.log('Horizon local PDF runtime ready.');
 }finally{await office.close();await documents.close();}
}
