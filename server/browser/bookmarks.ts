import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

const input=z.object({title:z.string().trim().min(1).max(200),url:z.string().trim().max(2048).transform((value,ctx)=>{
 try{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||!url.hostname||url.password||url.username)throw new Error();
  return url.href;
 }catch{
  ctx.addIssue({code:'custom',message:'Use a complete HTTP or HTTPS URL without a username or password.'});
  return z.NEVER;
 }
})}).strict();

export function registerBrowserBookmarks(app:FastifyInstance,context:AppContext){
 const bucket='browser_bookmarks';
 app.get('/api/browser-bookmarks',async()=>({bookmarks:context.store.list(bucket)}));
 app.post('/api/browser-bookmarks',async(request,reply)=>{
  const data=input.parse(request.body);
  const rows=context.store.list(bucket);
  const existing=rows.find(item=>item.url===data.url);
  if(existing)return existing;
  if(rows.length>=5000)return reply.code(400).send({error:'Remove a bookmark before adding another.'});
  return context.store.put(bucket,{...data,id:randomUUID(),createdAt:new Date().toISOString()});
 });
 app.patch<{Params:{id:string}}>('/api/browser-bookmarks/:id',async(request,reply)=>{
  const record=context.store.get(bucket,request.params.id);
  if(!record)return reply.code(404).send({error:'Bookmark not found'});
  const data=input.parse(request.body);
  if(context.store.list(bucket).some(item=>item.id!==record.id&&item.url===data.url))return reply.code(409).send({error:'This URL already has a bookmark.'});
  return context.store.put(bucket,{...record,...data});
 });
 app.delete<{Params:{id:string}}>('/api/browser-bookmarks/:id',async(request)=>{context.store.delete(bucket,request.params.id);return {removed:true};});
 app.delete('/api/browser-bookmarks',async(request)=>{
  z.object({confirm:z.literal(true)}).strict().parse(request.body);
  const count=context.store.transaction(()=>{
   const rows=context.store.list(bucket);
   for(const row of rows)context.store.delete(bucket,row.id);
   return rows.length;
  });
  return {removed:count};
 });
}
