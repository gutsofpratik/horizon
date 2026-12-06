import {randomUUID} from 'node:crypto';
import {readFile,rename,rm,stat,writeFile} from 'node:fs/promises';

async function fingerprint(files:string[]){
 return Promise.all(files.map(async file=>{
  const info=await stat(file);
  if(!info.isFile())throw new Error('Runtime asset is missing');
  return [file,info.size,info.mtimeMs,info.ctimeMs];
 }));
}

export async function installationVerified(path:string,version:string,files:string[]){
 try{
  const saved=JSON.parse(await readFile(path,'utf8'));
  return saved.version===version&&JSON.stringify(saved.files)===JSON.stringify(await fingerprint(files));
 }catch{return false;}
}

export async function rememberInstallation(path:string,version:string,files:string[]){
 const temp=path+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temp,JSON.stringify({version,files:await fingerprint(files)}),{flag:'wx'});
  await rename(temp,path);
 }catch{
  await rm(temp,{force:true}).catch(()=>{});
 }
}
