import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

const input=z.object({
 id:z.uuid().optional(),
 title:z.string().trim().min(1).max(120),
 text:z.string().trim().min(1).max(200000),
 description:z.string().trim().max(500).default(''),
 projectId:z.string().max(200).nullable().optional(),
}).strict();

export function registerPromptLibrary(app:FastifyInstance,context:AppContext){
 const store=context.store;
 app.get('/api/prompt-library',request=>{
  const {projectId}=z.object({projectId:z.string().max(200).optional()}).strict().parse(request.query);
  return {prompts:store.list('prompt_library').filter(prompt=>!prompt.projectId||prompt.projectId===projectId)};
 });
 app.put('/api/prompt-library',request=>{
  const draft=input.parse(request.body);
  if(draft.projectId&&!store.get('projects',draft.projectId))throw new Error('Project not found');
  const previous=draft.id?store.get('prompt_library',draft.id):undefined;
  if(draft.id&&!previous)throw new Error('Saved prompt not found');
  return store.put('prompt_library',{...draft,id:previous?.id??randomUUID(),createdAt:previous?.createdAt??new Date().toISOString()});
 });
 app.delete<{Params:{id:string}}>('/api/prompt-library/:id',request=>{
  store.delete('prompt_library',request.params.id);
  return {removed:true};
 });
}
