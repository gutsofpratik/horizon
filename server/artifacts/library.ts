import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

const title=z.string().trim().min(1).max(200);
const duplicate=z.object({title,version:z.number().int().positive()}).strict();

export function registerArtifactLibraryRoutes(app:FastifyInstance,context:AppContext){
 const store=context.store;
 app.patch<{Params:{id:string}}>('/api/artifacts/:id/title',(request,reply)=>{
  const input=z.object({title}).strict().parse(request.body);
  const artifact=store.get('artifacts',request.params.id);
  if(!artifact)return reply.code(404).send({error:'Saved artifact not found'});
  return store.put('artifacts',{...artifact,title:input.title});
 });
 app.post<{Params:{id:string}}>('/api/artifacts/:id/duplicate',(request,reply)=>{
  const input=duplicate.parse(request.body);
  const artifact=store.get('artifacts',request.params.id);
  if(!artifact)return reply.code(404).send({error:'Saved artifact not found'});
  const revision=artifact.versions?.find((record:{number:number})=>record.number===input.version);
  const source=revision?.source??(artifact.version===input.version?artifact.source:undefined);
  if(typeof source!=='string')return reply.code(404).send({error:'That artifact revision is unavailable'});
  const now=new Date().toISOString();
  return store.put('artifacts',{
   id:randomUUID(),title:input.title,type:revision?.type??artifact.type,language:revision?.language??artifact.language,
   projectId:artifact.projectId,conversationId:artifact.conversationId,source,version:1,
   versions:[{number:1,source,createdAt:now}],createdAt:now,derivedFrom:{artifactId:artifact.id,version:input.version},
  });
 });
}
