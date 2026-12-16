import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {ToolRegistry} from './registry.ts';
import type {AppContext} from '../app.ts';
import type {Entity,Store} from '../storage/database.ts';

const retention=100;
function ordered(store:Store){
 return store.list('notifications').sort((a,b)=>String(b.createdAt??b.updatedAt).localeCompare(String(a.createdAt??a.updatedAt))||b.id.localeCompare(a.id));
}
export function saveNotification(store:Store,value:Entity){
 return store.transaction(()=>{
  const saved=store.put('notifications',value);
  for(const item of ordered(store).slice(retention))store.delete('notifications',item.id);
  return saved;
 });
}
export function registerNotificationTools(registry:ToolRegistry){
 registry.register({name:'notification_send',capability:'conversation',description:'Deliver a persistent in-app completion or attention notification with a link to this saved chat. It appears in the app notification inbox while Horizon is open. This does not send email, SMS or a system push. Unavailable in incognito.',input:z.object({title:z.string().trim().min(1).max(120),message:z.string().trim().min(1).max(2000)}).strict(),handler:(args,ctx)=>{if(ctx.incognito)throw new Error('Persistent notifications require a saved chat');const notification=saveNotification(ctx.app.store,{id:randomUUID(),...args,conversationId:ctx.conversationId,createdAt:new Date().toISOString(),read:false});ctx.emit('notification.created',{notification});return {notification,delivered:true,channel:'in-app'};}});
 registry.register({name:'notification_list',capability:'conversation',description:'Read notifications created for this saved conversation.',input:z.object({}).strict(),handler:(_args,ctx)=>({notifications:ctx.incognito?[]:ctx.app.store.list('notifications').filter(item=>item.conversationId===ctx.conversationId).slice(0,30)})});
}
export function registerNotificationRoutes(app:any,context:AppContext){
 const store=context.store;
 store.transaction(()=>{for(const item of ordered(store).slice(retention))store.delete('notifications',item.id);});
 app.get('/api/notifications',async()=>{
  const notifications=ordered(store);
  return {notifications,unreadCount:notifications.filter(item=>!item.read).length};
 });
 app.post('/api/notifications/read-all',async()=>{
  store.transaction(()=>{
   for(const item of store.list('notifications'))if(!item.read)store.put('notifications',{...item,read:true});
  });
  return {read:true};
 });
 app.post('/api/notifications/:id/read',async(request:any)=>{const item=context.store.get('notifications',request.params.id);if(!item)throw new Error('Notification not found');context.store.put('notifications',{...item,read:true});return {read:true};});
}
