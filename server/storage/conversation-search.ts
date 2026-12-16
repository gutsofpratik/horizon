import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import type {Store} from './database.ts';
import {activeMessageBranch} from './message-pages.ts';

const filters=z.object({
 q:z.string().trim().max(200).default(''),
 project:z.string().max(200).optional(),
 archive:z.enum(['all','current','archived']).default('all'),
 from:z.iso.date().optional(),
 to:z.iso.date().optional(),
}).strict();

type SearchFilters=z.infer<typeof filters>;

function excerpt(value:string,words:string[]){
 const compact=value.replace(/\s+/g,' ').trim();
 const lower=compact.toLowerCase();
 const hit=words.map(word=>lower.indexOf(word)).filter(position=>position>=0).sort((a,b)=>a-b)[0]??0;
 const start=Math.max(0,hit-65),end=Math.min(compact.length,start+215);
 return (start?'…':'')+compact.slice(start,end)+(end<compact.length?'…':'');
}

export function searchSavedChats(store:Store,input:SearchFilters){
 const words=input.q.toLowerCase().split(/\s+/).filter(Boolean);
 const where=["bucket='conversations'","COALESCE(json_extract(payload,'$.incognito'),0)=0","json_extract(payload,'$.trashedAt') IS NULL"];
 const args:string[]=[];
 if(input.project==='personal')where.push("json_extract(payload,'$.projectId') IS NULL");
 else if(input.project){where.push("json_extract(payload,'$.projectId')=?");args.push(input.project);}
 if(input.archive!=='all')where.push("COALESCE(json_extract(payload,'$.archived'),0)="+(input.archive==='archived'?'1':'0'));
 const start=input.from?Date.parse(input.from):Number.NEGATIVE_INFINITY;
 const end=input.to?Date.parse(input.to)+86400000:Number.POSITIVE_INFINITY;
 if(start>=end)throw Object.assign(new Error('Choose an end date on or after the start date'),{statusCode:400});
 const inRange=(date:string)=>{const time=Date.parse(date);return !input.from&&!input.to||time>=start&&time<end;};
 const results:{id:string;title:string;date:string;messageId?:string;role?:string;excerpt?:string}[]=[];
 const rows=store.db.prepare('SELECT payload FROM entities WHERE '+where.join(' AND ')+' ORDER BY updated_at DESC,id');
 // Walk the saved active branch so every returned message can open at its existing anchor.
 for(const row of rows.iterate(...args)){
  const chat=JSON.parse(String(row.payload));
  const title=String(chat.title??'New conversation');
  const date=chat.updatedAt??chat.createdAt;
  const matchesTitle=words.every(word=>title.toLowerCase().includes(word));
  if(!words.length){if(inRange(date))results.push({id:chat.id,title,date});}
  else{
   const messages=activeMessageBranch(chat).filter(message=>['user','assistant'].includes(message.role)&&typeof message.content==='string'&&message.content.trim()&&inRange(message.createdAt??date));
   const found=messages.filter(message=>words.every(word=>message.content.toLowerCase().includes(word))).slice(-4).reverse();
   for(const message of found)results.push({id:chat.id,title,date:message.createdAt??date,messageId:message.id,role:message.role,excerpt:excerpt(message.content,words)});
   if(!found.length&&matchesTitle&&inRange(date))results.push({id:chat.id,title,date});
  }
  if(results.length>=100)break;
 }
 return results.slice(0,100);
}

export function registerConversationSearch(app:FastifyInstance,context:AppContext){
 app.get('/api/conversation-search',request=>({results:searchSavedChats(context.store,filters.parse(request.query))}));
}
