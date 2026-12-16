import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import type {Store} from './database.ts';

const text=z.object({title:z.string().trim().min(1).max(150),content:z.string().trim().min(1).max(20000)}).strict();
const create=text.extend({conversationId:z.string().min(1).max(200),messageId:z.string().min(1).max(200)}).strict();
const patch=text.partial().extend({archived:z.boolean().optional()}).strict();

export function projectReferences(store:Store,projectId:string){
 return store.list('project_references').filter(item=>item.projectId===projectId);
}

export function registerProjectReferences(app:FastifyInstance,context:AppContext){
 const {store}=context;
 app.get<{Params:{id:string}}>('/api/projects/:id/references',async(request,reply)=>{
  const project=store.get('projects',request.params.id);
  if(!project)return reply.code(404).send({error:'Project not found'});
  return {references:projectReferences(store,project.id).map(ref=>{
   const chat=store.metadata('conversations',ref.conversationId);
   return {...ref,sourceAvailable:!!(chat&&!chat.trashedAt&&chat.projectId===project.id)};
  })};
 });
 app.post<{Params:{id:string}}>('/api/projects/:id/references',async(request,reply)=>{
  const project=store.get('projects',request.params.id);
  if(!project)return reply.code(404).send({error:'Project not found'});
  const input=create.parse(request.body);
  const chat=store.metadata('conversations',input.conversationId);
  const source=store.db.prepare('SELECT json_extract(payload,\'$.role\') AS role FROM conversation_message_index WHERE conversation_id=? AND message_id=?').get(input.conversationId,input.messageId);
  if(!chat||chat.projectId!==project.id||chat.incognito||chat.trashedAt||source?.role!=='assistant')return reply.code(404).send({error:'Choose a saved response from this project.'});
  if(projectReferences(store,project.id).length>=100)return reply.code(409).send({error:'This project has reached its limit of 100 references.'});
  return store.put('project_references',{...input,id:randomUUID(),projectId:project.id,createdAt:new Date().toISOString()});
 });
 app.patch<{Params:{id:string;reference:string}}>('/api/projects/:id/references/:reference',async(request,reply)=>{
  const {id,reference}=request.params;
  const previous=store.get('project_references',reference);
  if(!store.get('projects',id)||previous?.projectId!==id)return reply.code(404).send({error:'Project reference not found'});
  return store.put('project_references',{...previous,...patch.parse(request.body),id:reference});
 });
 app.delete<{Params:{id:string;reference:string}}>('/api/projects/:id/references/:reference',async(request,reply)=>{
  const {id,reference}=request.params;
  const previous=store.get('project_references',reference);
  if(!store.get('projects',id)||previous?.projectId!==id||!previous.archived)return reply.code(409).send({error:'Archive the reference before detaching it.'});
  store.delete('project_references',reference);
  return {removed:true};
 });
}
