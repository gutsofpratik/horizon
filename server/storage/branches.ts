import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

type BranchMessage={id:string;role:string;content?:string;createdAt?:string;parentId?:string|null};
const identifier=z.string().min(1).max(200);
const clean=(message:BranchMessage)=>({id:message.id,role:message.role,text:String(message.content??'').trim().slice(0,2000),at:message.createdAt});
const isVisible=(message:BranchMessage)=>['user','assistant'].includes(message.role)&&!!message.content?.trim();

function branchMap(chat:{messages?:BranchMessage[];headId?:string}){
 const stored=chat.messages??[];
 const messages=!chat.headId&&stored.every(message=>!message.parentId)?stored.map((message,index)=>({...message,parentId:stored[index-1]?.id??null})):stored;
 const current=chat.headId??messages.at(-1)?.id;
 const byId=new Map(messages.map(message=>[message.id,message]));
 const children=new Map<string|null,number>();
 for(const message of messages){const parent=message.parentId??null;children.set(parent,(children.get(parent)??0)+1);}
 const heads=messages.filter(message=>!children.has(message.id)||message.id===current);
 const ancestry=(head:string)=>{
  if(!byId.has(head))return undefined;
  const seen=new Set<string>(),path:BranchMessage[]=[];
  let next=byId.get(head);
  while(next&&!seen.has(next.id)){
   seen.add(next.id);path.push(next);next=next.parentId?byId.get(next.parentId):undefined;
  }
  return path.reverse();
 };
 return {heads,current,children,ancestry};
}

export function conversationBranches(chat:{messages?:BranchMessage[];headId?:string}){
 const tree=branchMap(chat);
 const visible=tree.heads.filter(head=>head.id===tree.current||tree.ancestry(head.id)?.some(isVisible));
 return {current:tree.current,branches:visible.slice(-79).concat(visible.slice(0,-79).filter(head=>head.id===tree.current)).map(head=>{
  const path=tree.ancestry(head.id)!;
  let forkPosition=-1;
  for(let index=path.length-1;index>=0;index--){if((tree.children.get(path[index].parentId??null)??0)>1){forkPosition=index;break;}}
  const fork=path.slice(0,Math.max(0,forkPosition)).filter(isVisible).at(-1);
  const label=path.slice(Math.max(0,forkPosition)).find(isVisible)??path.filter(isVisible).at(-1);
  const name=label?.content?.trim().replace(/\s+/g,' ').slice(0,86)??'Untitled branch';
  return {head:head.id,name,at:head.createdAt,fork:fork?clean(fork):undefined,current:head.id===tree.current};
 })};
}
export function compareBranches(chat:{messages?:BranchMessage[];headId?:string},left:string,right:string){
 const {ancestry}=branchMap(chat);
 const a=ancestry(left),b=ancestry(right);
 if(!a||!b)return undefined;
 let common=0;
 while(common<a.length&&common<b.length&&a[common].id===b[common].id)common++;
 const leftOnly=a.slice(common).filter(isVisible),rightOnly=b.slice(common).filter(isVisible);
 const shared=a.slice(0,common).filter(isVisible).at(-1);
 return {shared:shared?clean(shared):null,left:leftOnly.slice(0,60).map(clean),right:rightOnly.slice(0,60).map(clean),leftCount:leftOnly.length,rightCount:rightOnly.length};
}
export function registerBranches(app:FastifyInstance,context:AppContext){
 const read=(id:string)=>{const chat=context.store.get('conversations',id)??context.ephemeral.get(id);return chat?.trashedAt?undefined:chat;};
 app.get<{Params:{id:string}}>('/api/conversations/:id/branches',async(request,reply)=>{
  const chat=read(request.params.id);
  if(!chat)return reply.code(404).send({error:'Conversation not found'});
  return conversationBranches(chat);
 });
 app.get<{Params:{id:string}}>('/api/conversations/:id/branches/compare',async(request,reply)=>{
  const chat=read(request.params.id);
  if(!chat)return reply.code(404).send({error:'Conversation not found'});
  const {left,right}=z.object({left:identifier,right:identifier}).strict().parse(request.query);
  const result=compareBranches(chat,left,right);
  return result??reply.code(404).send({error:'A selected branch is no longer available'});
 });
 app.post<{Params:{id:string}}>('/api/conversations/:id/branches/activate',async(request,reply)=>{
  const chat=read(request.params.id);
  if(!chat)return reply.code(404).send({error:'Conversation not found'});
  const {head}=z.object({head:identifier}).strict().parse(request.body);
  if(!branchMap(chat).ancestry(head))return reply.code(404).send({error:'Branch is unavailable'});
  const agent=context.ephemeral.get('agent');
  if(chat.activeRunId&&agent?.getRun(chat.activeRunId)?.status==='running')return reply.code(409).send({error:'Wait for the current response to finish before switching branches.'});
  if(context.ephemeral.get('messageQueue')?.list(chat.id).some((job:any)=>['queued','running','paused'].includes(job.status)))return reply.code(409).send({error:'Resolve the queued messages before switching branches.'});
  const next={...chat,headId:head};
  if(chat.incognito)context.ephemeral.set(chat.id,next);
  else context.store.put('conversations',next);
  return {head};
 });
}
