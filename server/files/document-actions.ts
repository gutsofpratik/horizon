import {isGenOfficeDocument} from '../../packages/contracts/src/document-preview.ts';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import type {AppContext} from '../app.ts';
import {desktopUsesNativeExecution,requestEdition} from '../runtime/edition.ts';
import {projectKey} from '../tools/files.ts';
import type {ToolRegistry} from '../tools/registry.ts';

const id=z.string().min(1).max(200);
const slide=z.number().int().min(0).max(9999);
const output=z.string().trim().min(1).max(140).regex(/^[^<>:"/\\|?*\x00-\x1f]+$/,'Use a filename without a folder');
const pixels=z.number().int().min(0).max(20000);
const format=z.enum(['png','jpeg','webp']);
const target=z.enum(['docx','xlsx','pptx','pdf','md','html','csv']);
const pdfOrder=z.array(slide).min(1).max(500).refine(values=>new Set(values).size===values.length,'Select each page once');
const pdfRotation=z.object({pageIndex:slide,delta:z.union([z.literal(90),z.literal(180),z.literal(270)])}).strict();
const operation=z.discriminatedUnion('action',[
 z.object({action:z.literal('render-preview'),page:z.number().int().min(1).max(10000)}).strict(),
 z.object({action:z.literal('pdf-info')}).strict(),
 z.object({action:z.literal('pdf-thumbnail'),page:slide}).strict(),
 z.object({action:z.literal('pdf-arrange'),order:pdfOrder,rotations:z.array(pdfRotation).max(500),confirmDelete:z.boolean()}).strict(),
 z.object({action:z.literal('pdf-extract'),pages:pdfOrder}).strict(),
 z.object({action:z.literal('pdf-merge'),ids:z.array(id).min(1).max(30).refine(values=>new Set(values).size===values.length,'Select each file once')}).strict(),
 z.object({action:z.literal('formats')}).strict(),
 z.object({action:z.literal('image-crop'),box:z.tuple([pixels,pixels,pixels,pixels]),format}).strict(),
 z.object({action:z.literal('image-resize'),width:pixels.min(1).max(10000),height:pixels.min(1).max(10000),format}).strict(),
 z.object({action:z.literal('image-rotate'),angle:z.number().finite().min(-360).max(360),format}).strict(),
 z.object({action:z.literal('transcription-info')}).strict(),
 z.object({action:z.literal('transcribe'),confirmProvider:z.boolean().default(false)}).strict(),
 z.object({action:z.literal('convert'),target,outputName:output}).strict(),
 z.object({action:z.literal('slide'),slide}).strict(),
 z.object({action:z.literal('slide-render'),slide}).strict(),
 z.object({action:z.literal('slide-edit'),slide,element:id,text:z.string().max(15000)}).strict(),
 z.object({action:z.literal('slide-delete'),slide,confirm:z.literal(true)}).strict(),
]);
export function parseConversionTargets(summary:string,extension:string){
 const match=summary.split(',').map(item=>item.trim().replace(/^target format:\s*/i,'')).find(item=>item.startsWith(extension+'→'));
 if(!match)return [];
 return match.split('→')[1].split('/').map(item=>target.safeParse(item.trim())).flatMap(item=>item.success?[item.data]:[]);
}

export function registerDocumentActions(app:FastifyInstance,context:AppContext,tools:ToolRegistry){
 app.post<{Params:{id:string}}>('/api/files/:id/document-action',async(request,reply)=>{
  const input=z.object({conversationId:id.optional(),projectId:id.optional(),operation}).strict().parse(request.body);
  const conversation=input.conversationId?context.store.get('conversations',input.conversationId):undefined;
  const projectId=conversation?conversation.projectId:input.projectId;
  if(input.conversationId&&(!conversation||conversation.incognito||conversation.trashedAt)||!conversation&&(!projectId||!context.store.get('projects',projectId)))return reply.code(404).send({error:'Saved workspace not found'});
  if(input.projectId&&input.projectId!==projectId)return reply.code(403).send({error:'Project scope does not match the conversation'});
  const scope={conversationId:conversation?.id??'project-file-actions',projectId};
  const file=context.store.get('files',request.params.id);
  if(!file||file.scope!==projectKey(scope))return reply.code(404).send({error:'File is unavailable in this workspace'});
  const extension=String(file.name).split('.').at(-1)?.toLowerCase()??'';
  const edition=requestEdition(request),executionEnvironmentId=desktopUsesNativeExecution(edition,context)?undefined:context.store.get('settings','main')?.executionEnvironmentId??undefined;
  const abort=new AbortController(),signal=AbortSignal.any([abort.signal,AbortSignal.timeout(300000)]);
  const disconnected=()=>{if(!reply.raw.writableFinished)abort.abort(new Error('Document action cancelled'));};
  reply.raw.once('close',disconnected);
  try{
   const ctx={app:context,...scope,edition,executionEnvironmentId,runId:'manual:document-action:'+randomUUID(),signal,emit:()=>{},loadedSkills:new Map<string,string>()};
   const call=async(name:string,args:Record<string,unknown>)=>{
    const result=await tools.execute({id:randomUUID(),name,arguments:args},ctx);
    if(result.status!=='succeeded')throw new Error(result.error?.message??'The document tool did not complete.');
    return result;
   };
   if(input.operation.action==='render-preview'){
    if(!isGenOfficeDocument(file.name))return reply.code(415).send({error:'GenOffice preview is unavailable for this format.'});
    const renderer=tools.tools.get('document_genoffice_render');
    const unavailable=renderer?.available?.();
    if(!renderer||unavailable)return reply.code(503).send({error:unavailable??'GenOffice is unavailable in this installation.'});
    const {page}=input.operation;
    try{
     const result=await renderer.handler(renderer.input.parse({file_id:file.id,page,scale:1,preview_only:true}),ctx);
     const image=result?.screenshot?.image;
     if(typeof image!=='string'||image.length>4*1024*1024||!image.startsWith('iVBORw0KGgo'))throw new Error('GenOffice did not return a valid page preview.');
     return reply.header('Cache-Control','no-store').send({page,image});
    }catch(fault){
     const error=(fault as Error).message;
     return reply.code(422).send({error:error.slice(0,500)});
    }
   }
   if(input.operation.action==='image-crop'||input.operation.action==='image-resize'||input.operation.action==='image-rotate'){
    if(!['png','jpeg','jpg','webp','gif'].includes(extension))return reply.code(400).send({error:'Choose a supported raster image.'});
    const {action,format,...values}=input.operation;
    const result=await call('image_transform',{...values,file_id:file.id,format,operation:action.slice(6)});
    return {files:result.files,dimensions:result.data?.dimensions,format};
   }
   if(input.operation.action==='transcription-info'||input.operation.action==='transcribe'){
    if(!['mp3','mp4','mpeg','mpga','m4a','wav','webm','ogg','flac'].includes(extension))return reply.code(400).send({error:'Choose a supported audio file.'});
    const settings:Record<string,any>=context.store.get('settings','main')??{};
    const remote=settings.voiceMode==='provider';
    const provider=remote&&settings.aiServices?.transcriptionProviderId?context.store.get('providers',settings.aiServices.transcriptionProviderId):undefined;
    const available=remote?!!(provider&&settings.aiServices?.transcriptionModel):context.ephemeral.has('modelRuntime')&&extension==='wav';
    const processing=remote?provider?.name??'Configured transcription provider':'On-device speech recognition';
    const limitation=remote&&!available?'Choose a transcription provider and model in Voice settings.'
     :!remote&&extension!=='wav'?'Local transcription accepts 16-bit PCM WAV audio up to two minutes.'
     :!available?'The on-device speech runtime is unavailable here.':undefined;
    if(input.operation.action==='transcription-info')return {remote,processing,available,limitation};
    if(!available||remote&&!input.operation.confirmProvider)return reply.code(400).send({error:limitation??'Confirm sending this audio to the configured provider.'});
    const result=await call('audio_transcribe',{file_id:file.id});
    return {text:String(result.data?.text??''),segments:result.data?.segments,processing,model:result.data?.model,truncated:result.data?.truncated};
   }
   if(input.operation.action==='formats'||input.operation.action==='convert'){
    const result=await call('document_genoffice_formats',{});
    const formats=parseConversionTargets(String(result.data?.summary??result.summary??''),extension);
    if(input.operation.action==='formats')return {formats};
    if(!formats.includes(input.operation.target))return reply.code(400).send({error:'This conversion is unavailable for the selected source.'});
    const {target,outputName}=input.operation;
    const converted=await call('document_genoffice_convert',{file_id:file.id,to:target,output_name:outputName,...(target==='csv'?{neutralize_formulas:true}:{})});
    return {files:converted.files??[],warnings:converted.data?.warnings??[]};
   }
   if(input.operation.action==='pdf-info'||input.operation.action==='pdf-thumbnail'||input.operation.action==='pdf-arrange'||input.operation.action==='pdf-extract'||input.operation.action==='pdf-merge'){
    if(extension!=='pdf')return reply.code(400).send({error:'PDF operations require a .pdf file.'});
    const op=input.operation;
    const base={file_id:file.id};
    if(op.action==='pdf-thumbnail'){
     const rendered=await call('document_genoffice_render',{...base,page:op.page+1,scale:0.5,preview_only:true});
     const image=rendered.data?.screenshot?.image;
     if(typeof image!=='string')throw new Error('This PDF page could not be rendered.');
     return {image};
    }
    if(op.action==='pdf-merge'){
     for(const id of op.ids){
      const item=context.store.get('files',id);
      if(!item||item.id===file.id||item.scope!==file.scope||!/\.pdf$/i.test(item.name))return reply.code(404).send({error:'A selected PDF is unavailable in this workspace.'});
     }
     const result=await call('pdf_genoffice_pages',{...base,output_name:'merged.pdf',change:{action:'merge'},asset_file_ids:op.ids});
     return {files:result.files??[]};
    }
    const reading=await call('pdf_genoffice_read',{...base,page:1,max_chars:1});
    const pages=Number(reading.data?.detail?.pages);
    if(!Number.isSafeInteger(pages)||pages<1)throw new Error('The installed runtime could not determine this PDF’s page count.');
    if(op.action==='pdf-info'){
     const candidates=context.store.list('files').filter(item=>item.id!==file.id&&item.scope===file.scope&&/\.pdf$/i.test(item.name));
     return {pages,others:candidates.map(({id,name})=>({id,name}))};
    }
    if(pages>500)return reply.code(400).send({error:'The page organizer supports PDFs with up to 500 pages.'});
    const order=op.action==='pdf-extract'?op.pages:op.order;
    const kept=new Set(order);
    if(order.some(index=>index>=pages))return reply.code(400).send({error:'A selected page is outside the current PDF.'});
    if(op.action==='pdf-extract'){
     const result=await call('pdf_genoffice_pages',{...base,output_name:'extracted.pdf',change:{action:'extract',pages:order}});
     return {files:result.files??[]};
    }
    const removed=Array.from({length:pages},(_,index)=>index).filter(index=>!kept.has(index));
    if(removed.length&&!op.confirmDelete)return reply.code(400).send({error:'Confirm removing pages from the new PDF.'});
    if(op.rotations.some(item=>!kept.has(item.pageIndex))||new Set(op.rotations.map(item=>item.pageIndex)).size!==op.rotations.length)return reply.code(400).send({error:'Only retained pages can be rotated, once per page.'});
    const result=await call('pdf_genoffice_edit',{...base,output_name:'arranged.pdf',page_order:order,rotations:op.rotations,...(removed.length?{delete_pages:removed}:{})});
    return {files:result.files??[]};
   }
   if(extension!=='pptx')return reply.code(400).send({error:'Slide editing requires a PowerPoint .pptx.'});
   if(input.operation.action==='slide-render'){
    const rendered=await call('document_genoffice_render',{file_id:file.id,page:input.operation.slide+1,preview_only:true});
    const image=rendered.data?.screenshot?.image;
    if(typeof image!=='string')throw new Error('A slide thumbnail could not be rendered.');
    return {image};
   }
   const reading=await call('slides_genoffice_read',{file_id:file.id,slide:input.operation.slide,full:true});
   const details=reading.data?.detail;
   const page=details?.pages?.[0];
   if(!page||!Number.isInteger(details.slides)||page.index!==input.operation.slide)throw new Error('GenOffice did not return the selected slide. It may exceed the preview limit.');
   const elements=(page.elements??[]).filter((item:any)=>['shape','text'].includes(item?.type)&&typeof item.id==='string'&&typeof item.text==='string');
   if(input.operation.action==='slide')return {count:details.slides,page:page.index,elements,notes:page.notes};
   const options={file_id:file.id,output_name:String(file.name).replace(/\.pptx$/i,'').slice(0,120)+'-revised.pptx'};
   if(input.operation.action==='slide-delete'){
    if(details.slides<=1)return reply.code(400).send({error:'Keep at least one slide in the presentation.'});
    const revised=await call('slides_genoffice_delete',{...options,slide:page.index});
    return {files:revised.files??[],warnings:revised.data?.warnings??[]};
   }
   const {element,text}=input.operation;
   const shape=elements.find((item:any)=>item.id===element);
   if(!shape)return reply.code(409).send({error:'That text element is unavailable in the selected slide.'});
   const revised=await call('slides_genoffice_edit',{...options,ops:[{op:'setText',target:{slide:page.index,el:element},
    paragraphs:text.split(/\r?\n/).map(line=>({runs:[{text:line}]}))}]});
   return {files:revised.files??[],warnings:revised.data?.warnings??[]};
  }finally{reply.raw.removeListener('close',disconnected);}
 });
}
