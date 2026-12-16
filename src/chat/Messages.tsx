import {SaveProjectReference} from '../app/ProjectReferences';
import {ContextUsed} from './ContextUsed';
import {ThinkingTimeline} from './ThinkingTimeline';
import type {QuestionAnswers} from '../../packages/contracts/src/index';
import {AskUserResults,QuestionDialog,QuestionReceipt,type QuestionRequest} from './QuestionDialog';
import {ResearchProgress} from './ResearchProgress';

import {MemoryResults} from './MemoryResults';

import {FileResults} from './FileResults';

import {PlanResults} from './PlanResults';



import {artifactPhase} from './artifact-phase';

import {responsePhases} from './response-phases';

import {responseActivities,responseBranches} from './response-activities';

import {responseGroups} from './response-groups';

import {artifactAnchor} from './artifact-placement';

import {useState,useRef} from 'react';

import {Copy,Check,RotateCcw,Pencil,Bookmark,Link2,Quote,ChevronLeft,ChevronRight,Paperclip,AlertCircle,FileCode,Search,BookOpen,BookMarked} from 'lucide-react';
import {composerModes} from './ComposerModes';

import {Markdown} from '../components/Markdown';
import {inlineImageUrl} from './inline-image';

import {ReadAloud} from './ReadAloud';

export function visibleMessages(conversation:any){if(!conversation)return [];const all=conversation.messages??[];if(!conversation.headId)return all.filter((message:any)=>message.role!=='tool');const map=new Map<string,any>(all.map((message:any)=>[message.id,message]));const chain:any[]=[];const seen=new Set();let id=conversation.messagePageHeadId??conversation.headId;while(id&&!seen.has(id)){seen.add(id);const message=map.get(id);if(!message)break;chain.unshift(message);id=message.parentId;}return chain.filter(message=>message.role!=='tool'&&(message.role!=='assistant'||message.content||message.reasoning||message.reasoningFallback||['generating','interrupted','cancelled','failed'].includes(message.status)||message.tool_calls?.length||message.runId===conversation.activeRunId&&conversation.activeRunId||message.error));}

function MessageModeBadges({message}:{message:any}){
 const mode=message.taskMode&&message.taskMode!=='chat'?composerModes.find(m=>m.id===message.taskMode):null;
 const research=message.researchStrategy==='deep_search'?{label:'Deep Search',icon:Search}:message.researchStrategy==='deep_research'?{label:'Deep Research',icon:BookOpen}:null;
 if(!mode&&!research)return null;
 return <div className="message-mode-badges">
  {mode&&(()=>{const Icon=mode.icon;return <span className="composer-tag-pill"><Icon size={13}/><span>{mode.label}</span></span>;})()}
  {research&&(()=>{const Icon=research.icon;return <span className="composer-tag-pill"><Icon size={13}/><span>{research.label}</span></span>;})()}
 </div>;
}

function QuestionInteraction({question,onAnswered,onCancel}:{
 question:QuestionRequest;onAnswered:(answers:QuestionAnswers)=>void;onCancel:()=>void|Promise<void>;
}){
 if(question.status==='answered'&&question.answers)return <QuestionReceipt questions={question.questions} answers={question.answers}/>;
 return <QuestionDialog key={question.id} question={question} onAnswered={onAnswered} onCancel={onCancel}/>;
}

function Message({message,siblings,onRetry,onEdit,onBranch,onQuote,onSavePrompt,conversationId,projectId,incognito,artifactCards,allMessages,activities,voiceSettings,running,turnPhase,turnStartedAt,research,onResearchResume,onArtifact,question,onQuestionAnswered,onQuestionCancel,attachmentIds,request}:any){

 const [copied,setCopied]=useState(false);const isUser=message.role==='user';const generating=message.status==='generating';
 const tools=isUser?[]:responseActivities(message,allMessages,activities);
 const questionMessageId=question?(question.messageId??message.id):undefined;
 const phases=isUser?[]:responsePhases(message,tools,questionMessageId);
 const response=phases.flatMap((phase,index)=>{
  const ids=new Set(phase.toolMessageIds);
  const last=index===phases.length-1;
  const phaseTools=tools.filter(tool=>tool.messageId?ids.has(tool.messageId):last);
  const rounds=phase.workRounds;
  const pendingHere=question&&questionMessageId&&ids.has(questionMessageId)&&!phaseTools.some(tool=>tool.name==='ask_user'&&tool.result?.data?.questionId===question.id);
  const timelineTools=phaseTools.filter(tool=>tool.name!=='ask_user'||tool.result?.status==='failed'&&tool.result?.error?.code!=='CANCELLED');
  const phaseActive=generating&&last&&!['completed','failed','interrupted'].includes(turnPhase??'');
  const writing=phaseActive&&Boolean(phase.content)&&['decoding','generating'].includes(rounds.at(-1)?.engineStage)
   &&!['executing_tools','awaiting_approval','awaiting_answers','awaiting_answer','stopping','failed','interrupted'].includes(turnPhase??'');
  return [
   rounds.length>0&&(!pendingHere||timelineTools.length>0||rounds.some(round=>round.reasoning?.trim()))?<ThinkingTimeline key={'activity-'+rounds[0].id} message={message} rounds={rounds} tools={timelineTools}
    active={phaseActive} final={last} writing={writing} turnPhase={phaseActive?turnPhase:undefined}
    turnStartedAt={turnStartedAt}/>:null,
   <div key={phase.renderKey} className={'response-phase'+(writing?' streaming response-writing':'')+(phase.preamble?' response-preamble':'')}>
    {phase.content&&<Markdown text={phase.content}/>}
    {writing&&!rounds.some((round:any)=>round.reasoning?.trim()||round.reasoningFallback)&&!phaseTools.length&&
     <span className="life-announcement" role="status">Writing the response…</span>}
    {artifactCards(phase,index,phases)}
    <AskUserResults tools={phaseTools}/>
    {pendingHere&&<QuestionInteraction question={question} onAnswered={onQuestionAnswered} onCancel={onQuestionCancel}/>}
    <MemoryResults tools={phaseTools}/><PlanResults tools={phaseTools}/><FileResults tools={phaseTools} attachmentIds={attachmentIds} request={request}/>
   </div>,
  ];
 });

 const root=useRef<HTMLElement>(null);
 const [copiedLink,setCopiedLink]=useState(false),[referenceText,setReferenceText]=useState<string>();
 const messagePath=conversationId&&!incognito?'/chat/'+encodeURIComponent(conversationId)+'?message='+encodeURIComponent(message.id):undefined;
 const quote=()=>{
  const selection=window.getSelection();
  const inside=selection?.anchorNode&&selection.focusNode&&root.current?.contains(selection.anchorNode)&&root.current?.contains(selection.focusNode);
  const selected=inside?selection?.toString().trim():undefined;
  const quoted=String(selected||message.content||'').split('\n').map(line=>'> '+line).join('\n');
  if(quoted.trim()!=='>')onQuote?.(quoted+(messagePath?'\n\n[Original message]('+messagePath+')':''));
 };
 const link=async()=>{
  if(!messagePath)return;
  await navigator.clipboard.writeText(new URL(messagePath,location.origin).href);
  setCopiedLink(true);
 };
 const copy=async()=>{await navigator.clipboard.writeText(message.content);setCopied(true);setTimeout(()=>setCopied(false),1500);};const index=siblings.findIndex((item:any)=>(item.firstMessageId??item.id)===(message.firstMessageId??message.id));

 return <article ref={root} tabIndex={-1} data-message-anchors={(message.messageIds??[message.id]).join(' ')} className={`message ${isUser?'user-message':'assistant-message'}`} aria-label={isUser?'Your message':'Assistant response'}>

  {referenceText&&<SaveProjectReference source={{projectId,conversationId,messageId:message.id,content:referenceText}} onClose={()=>setReferenceText(undefined)}/>}
  {message.attachments?.length>0&&<div className="message-attachments">{message.attachments.map((file:any)=>{
   const image=inlineImageUrl(file);
   return image?<a className="message-image-attachment" key={file.id} href={image} target="_blank" rel="noopener noreferrer"><img src={image} alt={file.name} loading="lazy" decoding="async"/></a>
    :<a key={file.id} href={file.url} target="_blank" rel="noopener"><Paperclip size={15}/>{file.name}</a>;
  })}</div>}

  {isUser?<><MessageModeBadges message={message}/>{artifactCards(message,0,[message])}{message.content&&<Markdown text={message.content}/>}</>:response}
  {research&&research.runId===message.runId&&<ResearchProgress research={research} onResume={!running?onResearchResume:undefined} onArtifact={(id:string)=>onArtifact({id})}/>}

  {message.error&&<div className="message-error"><AlertCircle size={16}/>{message.error}</div>}
  {message.interruptionReason&&<p className="message-interruption">{message.interruptionReason}. Retry to run the request again.</p>}

  {!generating&&<div className="message-actions" role="group" aria-label={isUser?'Message actions':'Response actions'}>{onBranch&&siblings.length>1&&<div className="branch-controls"><button aria-label="Previous branch" disabled={index===0} onClick={()=>onBranch(siblings[index-1].id)}><ChevronLeft size={14}/></button><span>{index+1} / {siblings.length}</span><button aria-label="Next branch" disabled={index===siblings.length-1} onClick={()=>onBranch(siblings[index+1].id)}><ChevronRight size={14}/></button></div>}<button aria-label="Copy message" title={copied?'Copied':'Copy'} onClick={copy}>{copied?<Check size={15}/>:<Copy size={15}/>}</button>{message.content&&onQuote&&<button type="button" title="Quote in reply" aria-label="Quote in reply" onPointerDown={event=>event.preventDefault()} onClick={quote}><Quote size={15}/></button>}{messagePath&&<button type="button" title={copiedLink?'Link copied':'Copy message link'} aria-label={copiedLink?'Link copied':'Copy message link'} onClick={()=>void link()}>{copiedLink?<Check size={15}/>:<Link2 size={15}/>}</button>}{isUser&&onSavePrompt&&message.content&&<button type="button" title="Save as prompt" aria-label="Save as prompt" onClick={()=>onSavePrompt(message)}><Bookmark size={15}/></button>}{isUser?<>{onEdit&&<button aria-label="Edit message" title="Edit" onClick={()=>onEdit(message)}><Pencil size={15}/></button>}<button aria-label="Retry message" title="Retry" onClick={()=>onRetry(message)}><RotateCcw size={15}/></button></>:<><ReadAloud text={message.content??''} settings={voiceSettings}/>{!incognito&&projectId&&message.content&&<button type="button" title="Save project reference" aria-label="Save project reference" onPointerDown={event=>event.preventDefault()} onClick={()=>{const selection=window.getSelection();const selected=selection?.anchorNode&&selection.focusNode&&root.current?.contains(selection.anchorNode)&&root.current?.contains(selection.focusNode)?selection.toString().trim():'';setReferenceText(selected||message.content);}}><BookMarked size={15}/></button>}{!incognito&&conversationId&&<ContextUsed conversationId={conversationId} rounds={(message.rounds??[message]).flatMap((round:any)=>round.inferenceDiagnostics?[round.inferenceDiagnostics]:[])}/>}<button aria-label="Retry message" title="Retry" onClick={()=>onRetry({...message,id:message.firstMessageId??message.id})}><RotateCcw size={15}/></button></>}</div>}

 </article>;

}

export function Messages({conversation,onRetry,onEdit,onQuote,onSavePrompt,onFeedback,onBranch,activities=[],artifacts=[],onArtifact,running,selectedArtifactId,voiceSettings,research,onResearchResume,activeRunId,question,onQuestionAnswered,onQuestionCancel}:any){const allMessages=conversation?.messages??[];const attachmentIds=new Set<string>(allMessages.filter((item:any)=>item.role==='user').flatMap((item:any)=>(item.attachments??[]).map((file:any)=>file.id)));const visible=visibleMessages(conversation);const messages=responseGroups(visible,running?(activeRunId??conversation?.activeRunId):undefined);const questionMessage=question&&messages.filter((item:any)=>item.role==='assistant'&&item.runId===question.runId&&(!question.messageId||item.messageIds.includes(question.messageId))).at(-1);let request='';return <div className="messages conversation-transcript" role="feed" aria-label="Chat messages">{messages.map((message:any)=>{if(message.role==='user')request=message.content??'';return <div key={message.renderKey} className="message-turn"><Message running={running} turnPhase={running&&message.runId===(activeRunId??conversation?.activeRunId)?conversation?.turnPhase:undefined} turnStartedAt={running&&message.runId===(activeRunId??conversation?.activeRunId)?conversation?.turnStartedAt:undefined} research={research} onResearchResume={onResearchResume} onArtifact={(item:any)=>{const found=artifacts.find((artifact:any)=>artifact.id===item.id);if(found)onArtifact(found);}} voiceSettings={voiceSettings} key={message.renderKey} message={message} siblings={responseBranches(message,conversation.messages??[])} onRetry={onRetry} onEdit={onEdit} onQuote={onQuote} onSavePrompt={onSavePrompt} conversationId={conversation.id} projectId={conversation.projectId} incognito={conversation.incognito} onFeedback={onFeedback} onBranch={onBranch} allMessages={allMessages} attachmentIds={attachmentIds} request={request} activities={activities} question={message===questionMessage?question:undefined} onQuestionAnswered={onQuestionAnswered} onQuestionCancel={onQuestionCancel} artifactCards={(phase:any,index:number,phases:any[])=><div className="chat-artifacts">{artifacts.filter((item:any)=>item.conversationId===conversation?.id&&(conversation.messageArtifactAnchors?.[item.id]??artifactAnchor(item,messages,conversation.messages??[]))===message.id&&artifactPhase(item,phases,conversation.messages??[])===index).map((item:any)=><button key={item.id} className={`chat-artifact-card ${selectedArtifactId===item.id?'artifact-open':''}`} onClick={()=>onArtifact(item)}><span className="artifact-card-icon"><FileCode size={23}/></span><span><strong>{item.title}</strong><small>{item.type} · version {item.version} · Click to open</small></span><span className="artifact-card-action">{selectedArtifactId===item.id?'Hide':'Open'}</span></button>)}</div>}/></div>;})}

 {question&&!questionMessage&&<QuestionInteraction question={question} onAnswered={onQuestionAnswered} onCancel={onQuestionCancel}/>}
 </div>;}
