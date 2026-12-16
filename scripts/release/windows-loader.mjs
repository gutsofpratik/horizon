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
  const outputs=[];
  for(const entry of entries){
   if(!entry.isDirectory())continue;
   const build=join(builds,entry.name);
   if(entry.name.startsWith('webview2-com-sys-')){
    outputs.push(join(build,'out'));
   }else if(entry.name==='webview2-com-sys'){
    // Cargo can group build-script outputs under the crate name and fingerprint.
    const fingerprints=await readdir(build,{withFileTypes:true});
    for(const fingerprint of fingerprints){
     if(fingerprint.isDirectory())outputs.push(join(build,fingerprint.name,'out'));
    }
   }
  }
  for(const output of outputs){
   const candidate=await readIfPresent(join(output,arch,name));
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
