import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {Teams} from './service.ts';
import {isPlanReadTool} from '../agent/plan-approval.ts';
export function registerTeams(app:FastifyInstance,context:AppContext){const service=new Teams(context);context.ephemeral.set('teams',service);context.ephemeral.set('planReadTool',isPlanReadTool);app.addHook('onReady',async()=>service.startWorker());app.addHook('onClose',()=>service.close());
 app.get('/api/teams',()=>({teams:service.list()}));
 app.post('/api/teams',(request)=>service.create(request.body));
 app.get('/api/teams/:id',(request:any)=>service.snapshot(request.params.id));
 app.post('/api/teams/:id/tasks',(request:any)=>service.addTask(request.params.id,request.body));
 app.patch<{Params:{id:string;task:string}}>('/api/teams/:id/tasks/:task',request=>service.updateAssignment(request.params.id,request.params.task,request.body));
 app.get('/api/team-templates',()=>({templates:context.store.list('team_templates')}));
 app.post<{Params:{id:string}}>('/api/teams/:id/template',request=>{
  const {name}=z.object({name:z.string().trim().min(1).max(150)}).strict().parse(request.body);
  return service.saveTemplate(request.params.id,name);
 });
 app.delete<{Params:{id:string}}>('/api/team-templates/:id',request=>{
  context.store.delete('team_templates',request.params.id);
  return {removed:true};
 });
 app.post<{Params:{id:string}}>('/api/team-templates/:id/create',(request,reply)=>{
  const template=context.store.get('team_templates',request.params.id);
  if(template?.version!==1)return reply.code(404).send({error:'Saved team template not found'});
  const {name,projectId}=z.object({name:z.string().trim().min(1).max(150),projectId:z.string().max(200).nullable()}).strict().parse(request.body);
  return service.create({...template.configuration,name,projectId:projectId??undefined});
 });
 app.patch('/api/teams/:id/members/:member',(request:any)=>service.updateMember(request.params.id,request.params.member,request.body));
 app.post('/api/teams/:id/start',(request:any)=>service.start(request.params.id));
 app.post('/api/teams/:id/pause',(request:any)=>service.pause(request.params.id));
 app.post('/api/teams/:id/cancel',(request:any)=>service.pause(request.params.id,true));
 app.post('/api/teams/:id/tasks/:task/retry',(request:any)=>service.retry(request.params.id,request.params.task));
 app.post('/api/teams/:id/messages',(request:any)=>{const body=z.object({memberId:z.string().uuid(),text:z.string().min(1).max(20000)}).strict().parse(request.body);return service.message(request.params.id,'user',body.memberId,body.text);});
 app.get('/api/workspace/attention',()=>({approvals:[...context.ephemeral.entries()].filter(([key])=>key.startsWith('approval:')).map(([,item])=>item.record),plans:context.store.list('plan_gates').filter(p=>['awaiting_approval','changes_requested'].includes(p.status)),questions:context.store.list('questions').filter(q=>q.status==='pending')}));
}
