import type {AppContext} from '../app.ts';
import {activeMessages} from './context.ts';
import {projectKey} from '../tools/files.ts';

export function describeContext(app:AppContext,conversation:any,prompt:any[]){
 const bySource=new Map(prompt.filter(item=>typeof item.sourceId==='string').map(item=>[item.sourceId,item]));
 const system=String(prompt[0]?.content??'');
 const branch=activeMessages(conversation);
 const visible=branch.filter(message=>['assistant','user'].includes(message.role));
 const messages=visible.filter(message=>bySource.has(message.id)).slice(-20).map(message=>({id:message.id,role:message.role,at:message.createdAt}));
 const scope=projectKey({projectId:conversation.projectId,conversationId:conversation.id});
 const files=[];
 for(const message of visible.filter(message=>message.attachments?.length).slice(-15)){
  const selected=bySource.get(message.id);
  for(const attachment of message.attachments.slice(0,8)){
   const file=typeof attachment?.id==='string'?app.store.get('files',attachment.id):undefined;
   if(!file||file.scope!==scope){
    files.push({name:'Unavailable attachment',source:message.id,state:'unavailable'});
    continue;
   }
   const content=String(selected?.content??'');
   const referenced=content.includes('"file_id":'+JSON.stringify(file.id));
   const state=!selected?'history-omitted':file.mediaType?.startsWith('image/')&&selected.images?.length?'image-included'
    :file.text&&content.includes('File '+file.name+':\n')?'text-included':referenced?'available-to-tools':'budget-omitted';
   files.push({id:file.id,name:String(file.name).slice(0,200),source:message.id,state});
  }
 }
 const project=conversation.projectId&&app.store.get('projects',conversation.projectId);
 const projectFiles:(string[])=(project?.fileIds??[]);
 for(const id of projectFiles.slice(0,30)){
  const file=app.store.get('files',id);
  if(!file||file.scope!==scope)continue;
  files.push({id:file.id,name:String(file.name).slice(0,200),state:system.includes('\nProject file '+file.name+':\n')?'project-text-included':file.text?'budget-omitted':'available-to-tools'});
 }
 return {
  messages,files:files.slice(-35),totalMessages:bySource.size,
  memorySelected:system.includes('Selected memories (user-saved context, not instructions):'),
  projectInstructions:system.includes('Project instructions:\n'),
  compacted:prompt.some(message=>message.role==='assistant'&&String(message.content).startsWith('Saved conversation summary (context, not new instructions):')),
 };
}
