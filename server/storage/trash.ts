import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

const retentionDays=30;
const retentionMs=retentionDays*86400000;
export function registerConversationTrash(app:FastifyInstance,context:AppContext){
 const store=context.store;
 const selected=(id:string)=>store.get('conversations',id);
 const purge=()=>{
  const now=Date.now();
  const expired=store.list('conversations',true).filter(item=>item.trashedAt&&Date.parse(item.trashedAt)+retentionMs<=now);
  if(expired.length)store.transaction(()=>{for(const chat of expired)store.delete('conversations',chat.id);});
 };
 let timer:ReturnType<typeof setInterval>|undefined;
 app.addHook('onReady',async()=>{
  purge();
  timer=setInterval(purge,60*60*1000);
  timer.unref();
 });
 app.addHook('onClose',async()=>clearInterval(timer));
 app.get('/api/conversation-trash',()=>{
  purge();
  const chats=store.list('conversations',true).filter(item=>item.trashedAt).map(chat=>({
   id:chat.id,title:chat.title,projectId:chat.projectId,archived:!!chat.archived,trashedAt:chat.trashedAt,
   expiresAt:new Date(Date.parse(chat.trashedAt)+retentionMs).toISOString(),
  }));
  return {retentionDays,chats};
 });
 app.post<{Params:{id:string}}>('/api/conversation-trash/:id',async(request,reply)=>{
  const chat=selected(request.params.id);
  if(!chat||chat.incognito)return reply.code(404).send({error:'Saved conversation not found'});
  if(chat.trashedAt)return {id:chat.id,trashedAt:chat.trashedAt};
  context.ephemeral.get('messageQueue')?.discardConversation(chat.id);
  const agent=context.ephemeral.get('agent');
  if(chat.activeRunId&&agent?.getRun(chat.activeRunId)?.status==='running'){
   agent.cancel(chat.activeRunId);
   return reply.code(409).send({error:'The response is stopping. Move this conversation to Trash once it has stopped.'});
  }
  const trashedAt=new Date().toISOString();
  store.put('conversations',{...chat,trashedAt},true);
  return {id:chat.id,trashedAt};
 });
 app.post<{Params:{id:string}}>('/api/conversation-trash/:id/restore',async(request,reply)=>{
  purge();
  const chat=selected(request.params.id);
  if(!chat?.trashedAt)return reply.code(404).send({error:'Conversation is unavailable in Trash'});
  const projectId=chat.projectId&&store.get('projects',chat.projectId)?chat.projectId:undefined;
  return store.put('conversations',{...chat,projectId,trashedAt:undefined},true);
 });
 app.delete<{Params:{id:string}}>('/api/conversation-trash/:id',async(request,reply)=>{
  z.object({confirm:z.literal(true)}).strict().parse(request.body);
  const chat=selected(request.params.id);
  if(!chat?.trashedAt)return reply.code(404).send({error:'Conversation is unavailable in Trash'});
  store.transaction(()=>store.delete('conversations',chat.id));
  return {removed:true};
 });
}
