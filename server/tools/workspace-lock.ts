const tails=new Map<string,Promise<void>>();
/** Serialize the complete read/check/write transaction, including batch rollback. */
export async function withWorkspaceWriteLock<T>(key:string,signal:AbortSignal,operation:()=>Promise<T>):Promise<T>{
 signal.throwIfAborted();
 const previous=tails.get(key)??Promise.resolve();
 let release!:()=>void;
 const current=new Promise<void>(resolve=>{release=resolve;});
 const tail=previous.then(()=>current);
 tails.set(key,tail);

 let rejectCancellation!:(reason:unknown)=>void;
 const cancellation=new Promise<never>((_,reject)=>{rejectCancellation=reject;});
 const abort=()=>rejectCancellation(signal.reason);
 signal.addEventListener('abort',abort,{once:true});
 try{
  try{await Promise.race([previous,cancellation]);}
  finally{signal.removeEventListener('abort',abort);}
  signal.throwIfAborted();
  return await operation();
 }finally{
  release();
  // A cancelled waiter releases only its own slot. The previous writer still owns the workspace.
  if(tails.get(key)===tail)void tail.then(()=>{if(tails.get(key)===tail)tails.delete(key);});
 }
}
export const mutatesWorkspace=(name:string)=>/^(files_(write|patch|append|copy|move|delete|batch_edit|revert)|directory_(create|copy|move|delete)|archive_(extract|create)|data_(write_csv|write_json|convert)|artifact_(save|create|update|patch|draft_(start|resume|write|finish)|export))$/.test(name);
