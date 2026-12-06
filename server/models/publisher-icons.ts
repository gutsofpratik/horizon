const publisherName=/^[a-z0-9][a-z0-9._-]{0,79}$/i;
const avatarHosts=new Set(['huggingface.co','cdn-avatars.huggingface.co','cdn-uploads.huggingface.co']);
const avatars=new Map<string,{expires:number;result:Promise<string|null>}>();

async function lookupAvatar(publisher:string){
 for(const collection of ['organizations','users']){
  try{
   const response=await fetch(new URL('/api/'+collection+'/'+encodeURIComponent(publisher)+'/overview','https://huggingface.co'),{redirect:'error',signal:AbortSignal.timeout(4500)});
   if(!response.ok)continue;
   const {avatarUrl}=await response.json();
   if(typeof avatarUrl!=='string')continue;
   const avatar=new URL(avatarUrl,'https://huggingface.co');
   if(avatar.protocol==='https:'&&!avatar.username&&!avatar.password&&!avatar.port&&avatarHosts.has(avatar.hostname))return avatar.href;
  }catch{ /* A badge can show an initial when the catalog is offline. */ }
 }
 return null;
}

export function modelPublisherIcon(publisher:string):Promise<string|null>{
 if(!publisherName.test(publisher))return Promise.resolve(null);
 const key=publisher.toLowerCase();
 const previous=avatars.get(key);
 if(previous&&previous.expires>Date.now())return previous.result;
 if(avatars.size>=256&&!previous)avatars.delete(avatars.keys().next().value!);
 const entry={expires:Date.now()+60000,result:lookupAvatar(publisher)};
 avatars.set(key,entry);
 void entry.result.then(url=>{entry.expires=Date.now()+(url?86400000:300000);});
 return entry.result;
}
