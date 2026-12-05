import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';

/** A portable Windows executable must travel with its matching native loader. */
export async function readWindowsLoader(directory,arch){
 const expected={x64:0x8664,arm64:0xaa64}[arch];
 if(!expected)throw new Error('Unsupported Windows loader architecture: '+arch);
 const name='WebView2Loader.dll';
 let bytes=await readIfPresent(join(directory,name));
 if(!bytes){
  const builds=join(directory,'build');
  const entries=await readdir(builds,{withFileTypes:true}).catch(error=>{
   if(error.code==='ENOENT')return [];
   throw error;
  });
  for(const entry of entries){
   if(!entry.isDirectory()||!entry.name.startsWith('webview2-com-sys-'))continue;
   const candidate=await readIfPresent(join(builds,entry.name,'out',arch,name));
   if(!candidate)continue;
   if(bytes&&!bytes.equals(candidate))throw new Error('Multiple WebView2 loaders found. Use a clean Cargo target directory.');
   bytes=candidate;
  }
 }
 if(!bytes)throw new Error('WebView2Loader.dll is required for the Windows package. Rebuild the native target before packaging.');
 if(bytes.length<64||bytes.readUInt16LE(0)!==0x5a4d)throw new Error('WebView2Loader.dll is not a valid Windows library');
 const header=bytes.readUInt32LE(0x3c);if(header>bytes.length-6||bytes.readUInt32LE(header)!==0x4550)throw new Error('WebView2Loader.dll is not a valid Windows library');
 if(bytes.readUInt16LE(header+4)!==expected)throw new Error('WebView2Loader.dll architecture does not match '+arch);
 return bytes;
}

async function readIfPresent(path){
 try{return await readFile(path);}catch(error){
  if(error.code==='ENOENT')return undefined;
  throw error;
 }
}
