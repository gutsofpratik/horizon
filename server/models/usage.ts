import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';

export function modelExecutionLocation(provider:{id?:string;[key:string]:any}|undefined){
 if(provider?.id==='builtin')return 'local';
 if(!provider)return 'unknown';
 if(provider.baseUrl){
  try{
   const host=new URL(provider.baseUrl).hostname;
   return host==='localhost'||host==='[::1]'||host==='127.0.0.1'?'local':'cloud';
  }catch{return 'unknown';}
 }
 return ['anthropic','openai','openrouter','gemini','vertex','bedrock'].includes(provider.type??'')?'cloud':'unknown';
}

export function modelUsage(context:AppContext,from:string,through:string){
 const lower=Date.parse(from),upper=Date.parse(through)+86400000;
 if(lower>=upper)throw Object.assign(new Error('Choose an end date on or after the start date'),{statusCode:400});
 const keys=['inputTokens','cachedTokens','generatedTokens'] as const;
 type Key=typeof keys[number];
 type Metric={total:number;reported:number};
 type Row={day:string;providerId:string;provider:string;model:string;location:string;rounds:number}&Record<Key,Metric>;
 const results=new Map<string,Row>();
 const providers=new Map(context.store.list('providers').map(provider=>[provider.id,provider]));
 const rows=context.store.db.prepare("SELECT payload FROM entities WHERE bucket='inference_rounds' AND json_extract(payload,'$.createdAt')>=? AND json_extract(payload,'$.createdAt')<? ORDER BY json_extract(payload,'$.createdAt') DESC");
 for(const item of rows.iterate(new Date(lower).toISOString(),new Date(upper).toISOString())){
  const record=JSON.parse(String(item.payload));
  const provider=providers.get(record.providerId);
  const day=record.createdAt.slice(0,10),location=record.executionLocation??modelExecutionLocation(provider??(record.providerId==='builtin'?{id:'builtin'}:undefined));
  const id=JSON.stringify([day,record.providerId,record.model,location]);
  const row=results.get(id)??{day,providerId:record.providerId,provider:provider?.name??record.providerId,model:record.model,location,rounds:0,inputTokens:{total:0,reported:0},cachedTokens:{total:0,reported:0},generatedTokens:{total:0,reported:0}};
  row.rounds++;
  for(const key of keys){
   const count=record[key];
   if(typeof count==='number'&&Number.isFinite(count)&&count>=0){row[key].reported++;row[key].total+=count;}
  }
  results.set(id,row);
 }
 return [...results.values()];
}

export function registerModelUsage(app:FastifyInstance,context:AppContext){
 app.get('/api/model-usage',request=>{
  const input=z.object({from:z.iso.date(),through:z.iso.date()}).strict().parse(request.query);
  return {rows:modelUsage(context,input.from,input.through)};
 });
}
