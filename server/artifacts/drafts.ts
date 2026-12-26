import {latestArtifact} from './access.ts';
import {z} from 'zod';import {randomUUID} from 'node:crypto';import {ToolRegistry,ToolError,type ToolContext} from '../tools/registry.ts';
const kind=z.enum(['html','svg','markdown','code','mermaid','document']);
import {readCheckpoint,saveCheckpoint,saveArtifact,publishArtifactRevision} from './checkpoints.ts';
function checkpoint(id:string,ctx:ToolContext){const draft=readCheckpoint(id,ctx);if(!draft||draft.conversationId!==ctx.conversationId||draft.status==='published')throw new ToolError('DRAFT_NOT_FOUND','Unfinished draft not found in this chat');return draft;}
function ownedDraft(id:string,ctx:ToolContext){const draft=checkpoint(id,ctx);if(draft.runId!==ctx.runId)throw new ToolError('DRAFT_RESUME_REQUIRED','Read and explicitly resume the draft before writing');return draft;}
const emitDraft=(draft:any,ctx:ToolContext)=>ctx.emit('artifact.drafting',{id:draft.id,draftId:draft.id,artifactId:draft.artifact_id,title:draft.title,type:draft.type,language:draft.language,source:draft.source,conversationId:ctx.conversationId,creationRunId:ctx.runId,creationMessageId:draft.creationMessageId,version:0,versions:[],isDraft:true,draftStatus:'generating'});
export function registerDraftTools(registry:ToolRegistry){
 registry.register({name:'artifact_draft_read',description:'Read a bounded part of an unfinished draft in this chat.',input:z.object({draft_id:z.string(),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(12000).default(12000)}).strict(),handler:(args,ctx)=>{const draft=checkpoint(args.draft_id,ctx);return {draft_id:draft.id,revision:draft.revision,source:draft.source.slice(args.offset,args.offset+args.limit),characters:draft.source.length,next_offset:Math.min(draft.source.length,args.offset+args.limit),truncated:args.offset+args.limit<draft.source.length};}});
 registry.register({name:'artifact_draft_resume',description:'Resume an unfinished saved draft in this chat without losing its source. Resuming only acquires the writer lease. Read the checkpoint with artifact_draft_read and apply requested changes with artifact_draft_write before finishing.',input:z.object({draft_id:z.string()}).strict(),handler:(args,ctx)=>{const draft=checkpoint(args.draft_id,ctx);if(draft.runId&&draft.runId!==ctx.runId){const run=ctx.app.store.get('runs',draft.runId);if(run?.status==='running'||(!run&&draft.status==='generating'))throw new ToolError('DRAFT_BUSY','Another run is still writing this draft');}const value=saveCheckpoint({...draft,runId:ctx.runId,status:'generating'},ctx);emitDraft(value,ctx);return {draft_id:value.id,revision:value.revision,characters:value.source.length,artifact_id:value.artifact_id,expected_version:value.expected_version,next:'Checkpoint unchanged. Apply any requested changes with artifact_draft_write before publishing. Finishing closes the draft.'};}});
 registry.register({name:'artifact_draft_start',description:'Open a compatibility draft only when recovering an explicit draft workflow. For ordinary artifacts, use artifact_save. Return a draft ID; write real source, then finish. For native iOS source use type code and language swift.',input:z.object({title:z.string().min(1).max(200),type:kind,language:z.string().max(80).optional(),artifact_id:z.string().optional(),expected_version:z.number().int().positive().optional()}).strict(),handler:async(args,ctx)=>{if(Boolean(args.artifact_id)!==Boolean(args.expected_version))throw new ToolError('DRAFT_ARGUMENTS','For a revision provide artifact_id and expected_version together');if(args.artifact_id){const existing=await latestArtifact(args.artifact_id,ctx);if(existing.version!==args.expected_version)throw new ToolError('VERSION_CONFLICT','Read the current artifact version before drafting');}const draft={...args,id:randomUUID(),source:'',conversationId:ctx.conversationId,runId:ctx.runId,creationMessageId:ctx.messageId,revision:0,status:'generating',startedAt:Date.now()};saveCheckpoint(draft,ctx);emitDraft(draft,ctx);return {draft_id:draft.id,characters:0,summary:'Opened artifact code panel'};}});
 registry.register({name:'artifact_draft_write',description:'Write the current real source into an owned draft and display it in the code panel. Replaces the draft source, so retries do not duplicate code. Write a skeleton first if useful, then replace it with the complete source before finishing.',input:z.object({draft_id:z.string(),source:z.string().min(1).max(500000)}).strict(),handler:(args,ctx)=>{const draft=ownedDraft(args.draft_id,ctx);draft.source=args.source;draft.revision++;saveCheckpoint(draft,ctx);emitDraft(draft,ctx);return {draft_id:draft.id,characters:draft.source.length,summary:'Updated the source shown in the code panel'};}});
 registry.register({
  name:'artifact_draft_finish',
  description:'Save the complete drafted source as a real artifact and open its preview when its format supports one. This does not compile native apps.',
  input:z.object({draft_id:z.string()}).strict(),
  handler:async(args,ctx)=>{
   const draft=ownedDraft(args.draft_id,ctx);
   if(!draft.source.trim())throw new ToolError('DRAFT_EMPTY','Append source before finishing');
   let result;
   if(draft.artifact_id){
    const existing=await latestArtifact(draft.artifact_id,ctx);
    if(existing.version!==draft.expected_version)throw new ToolError('VERSION_CONFLICT',
     'The artifact changed while drafting. The draft is retained. Read the latest artifact and the draft before merging.',
     {artifact_id:existing.id,expected_version:existing.version,draft_id:draft.id});
    result=await publishArtifactRevision(existing,draft.source,ctx);
   }else{
    const version={number:1,source:draft.source,createdAt:new Date().toISOString()};
    result={artifact:saveArtifact({id:draft.id,title:draft.title,type:draft.type,language:draft.language,source:draft.source,
     conversationId:ctx.conversationId,projectId:ctx.projectId,creationRunId:ctx.runId,creationMessageId:draft.creationMessageId,version:1,versions:[version]},ctx)};
   }
   saveCheckpoint({...draft,status:'published',runId:undefined,source:''},ctx);
   return result;
  },
 });
}
