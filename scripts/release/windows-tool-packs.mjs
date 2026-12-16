import {createHash,randomUUID} from 'node:crypto';
import {access,cp,mkdir,mkdtemp,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const computerUseRevision='e6eafda7804b25026f52e0a3d4e15302878e986b';
const computerUseDigest='f860e979ea749f2d75a806216cc52068811d1257763e09e6830225cf2b5d930f';

async function toolPackScratch(root,name){
 const cache=join(root,'.local','release-cache');
 await mkdir(cache,{recursive:true});
 return mkdtemp(join(cache,name+'-'));
}

async function downloadVerified(root,url,digest){
 const cache=join(root,'.local','release-cache','pinned');
 await mkdir(cache,{recursive:true});
 const target=join(cache,digest);
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const existing=await readFile(target).catch(error=>{if(error.code!=='ENOENT')throw error;});
 if(existing&&hash(existing)===digest)return target;
 const download=await fetch(url,{signal:AbortSignal.timeout(420000)});
 if(!download.ok)throw new Error('Dependency download failed (HTTP '+download.status+'): '+url);
 const bytes=Buffer.from(await download.arrayBuffer());
 if(hash(bytes)!==digest)throw new Error('Dependency checksum did not match: '+url);
 const pending=target+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(pending,bytes,{flag:'wx'});
  await rename(pending,target);
 }finally{await rm(pending,{force:true});}
 return target;
}

export async function bundleWindowsComputerUse({root,backend,arch,run}){
 const target=join(backend,'runtime','windows');
 await mkdir(target,{recursive:true});
 const scratch=await toolPackScratch(root,'windows-computer-use');
 const archive=await downloadVerified(root,'https://codeload.github.com/ifuryst/open-computer-use/tar.gz/'+computerUseRevision,computerUseDigest);
 await run('tar',['-xzf',archive,'--strip-components=1','-C',scratch]);
 const cwd=join(scratch,'apps','OpenComputerUseWindows');
 await cp(join(root,'runtime','ocu-stdio.go'),join(cwd,'horizon_stdio.go'));
 await run('go',['build','-trimpath','-o',join(target,'horizon-computer-use.exe'),'.'],{
  cwd,env:{...process.env,CGO_ENABLED:'0',GOOS:'windows',GOARCH:arch==='arm64'?'arm64':'amd64'}
 });
 await cp(join(scratch,'LICENSE'),join(target,'open-computer-use-LICENSE'));
}

const genOfficeVersion='0.13.886';
const genOfficeRevision='c57dc1a2a20a2af38cdaeedb536d86960d7eb382';
const genOfficeSourceDigest='aeb43c2ca9592e2b07a6b9245073ddb538ae695fe9e8c8f7c2b1f0b5f5344bb2';
const genOfficeInstallers={
 x64:'331cc44fd22ee67aca9d033180cfd53c1a961fbfd42a3ac201018cd27a29531a',
 arm64:'877c423229c723c0451450059e67cbdcd766a74dbe69961f6ea2677fd606f404',
};

export async function bundleWindowsGenOffice({root,backend,arch,run,npm}){
 const target=join(backend,'runtime','windows','genoffice');
 const scratch=await toolPackScratch(root,'windows-genoffice');
 const source=join(scratch,'source'),unpacked=join(scratch,'installer');
 await Promise.all([mkdir(source),mkdir(unpacked),mkdir(target,{recursive:true})]);
 const name='GenOfficeSetup-v'+genOfficeVersion+'-'+arch+'.exe';
 const [archive,cachedInstaller]=await Promise.all([
  downloadVerified(root,'https://codeload.github.com/genspark-ai/genoffice/tar.gz/'+genOfficeRevision,genOfficeSourceDigest),
  downloadVerified(root,'https://github.com/genspark-ai/genoffice/releases/download/v'+genOfficeVersion+'/'+name,genOfficeInstallers[arch])
 ]);
 const installer=join(scratch,name);
 await cp(cachedInstaller,installer);
 const system7z=join(process.env.ProgramFiles??'C:/Program Files','7-Zip','7z.exe');
 const extractor=await access(system7z).then(()=>system7z,()=> '7z.exe');
 await run(extractor,['e',installer,'-y','-r','-o'+unpacked,'app-*.7z']);
 const payloads=(await readdir(unpacked)).filter(file=>/^app-[\w-]+\.7z$/i.test(file));
 const expected=arch==='arm64'?['app-arm64.7z']:['app-64.7z','app-x64.7z'];
 const payload=payloads.find(file=>expected.includes(file))??(payloads.length===1?payloads[0]:undefined);
 if(!payload)throw new Error('Native GenOffice app archive was not found in '+name);
 await run(extractor,['x',join(unpacked,payload),'-y','-o'+target]);
 const cli=join(target,'resources','cli');
 await Promise.all([access(join(target,'GenOffice.exe')),access(join(cli,'node_modules')),access(join(target,'resources','wasm','pdfium.wasm'))]);
 // The upstream source contains a developer-local symlink. The native engine comes from the signed release payload.
 await run('tar',['-xzf',archive,'--exclude','*/native/xlsx-engine/target/release','--strip-components=1','-C',source]);
 for(const [from,to] of [
  ['genoffice-worker-api.ts','packages/cli/src/worker-api.ts'],
  ['genoffice-pdf-api.ts','packages/cli/src/worker-pdf-api.ts'],
  ['build-genoffice.mjs','build-worker.mjs'],
 ])await cp(join(root,'runtime',from),join(source,to));
 const renderer=join(source,'packages','cli','src','formats','app-export.ts');
 const code=await readFile(renderer,'utf8');
 const renderArgs='    ...launch.args,';
 if(!code.includes(renderArgs))throw new Error('GenOffice renderer launch contract changed');
 await writeFile(renderer,code.replace(renderArgs,renderArgs+`\n    ...(env.GENOFFICE_USER_DATA ? ['--user-data-dir='+env.GENOFFICE_USER_DATA] : []),\n    '--disable-gpu',\n    '--disable-quic',\n    '--proxy-server=http://127.0.0.1:1',\n    '--proxy-bypass-list=<-loopback>',\n    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',`));
 await run(process.execPath,[npm,'ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:source});
 await run(process.execPath,['build-worker.mjs'],{cwd:source});
 await cp(join(source,'packages','cli','dist','worker-api.cjs'),join(cli,'worker-api.cjs'));
 for(const filename of ['genoffice','genoffice.cmd','genoffice.cjs'])await rm(join(cli,filename),{force:true});
 for(const filename of ['LICENSE','NOTICE'])await cp(join(source,filename),join(target,filename));
}
