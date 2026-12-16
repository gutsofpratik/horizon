import {memo,useEffect,useId,useState} from 'react';
import {ActivityGlyph,ToolIcon,toolGlyph} from '../activity/ToolIcon';
import {Markdown} from '../components/Markdown';
import {prefillProgressLabel,responsePhaseLabel,toolActivityLabel} from './response-status';
import {activitySources,TimelineSources} from './TimelineEvidence';

function asTime(value:unknown){
 const time=typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
 return Number.isFinite(time)?time:undefined;
}

function elapsed(start:unknown,end:unknown){
 const first=asTime(start),last=asTime(end);
 return first!==undefined&&last!==undefined?Math.max(0,last-first):undefined;
}

function duration(milliseconds:number){
 if(milliseconds<1000)return '<1s';
 const seconds=Math.floor(milliseconds/1000);
 const minutes=Math.floor(seconds/60);
 const hours=Math.floor(minutes/60);
 if(hours)return `${hours}h ${minutes%60}m`;
 if(minutes)return `${minutes}m ${seconds%60}s`;
 return `${seconds}s`;
}

function toolDuration(milliseconds:number){
 return milliseconds<1000?`${Math.round(milliseconds)} ms`:milliseconds<10000?`${(milliseconds/1000).toFixed(1)}s`:duration(milliseconds);
}

function toolTarget(tool:any){
 const args=tool.arguments??{};
 return [args.query,args.url,args.path,args.file_path,args.title,args.filename,tool.result?.data?.query]
  .find((value):value is string=>typeof value==='string'&&Boolean(value.trim()));
}

function conciseTarget(tool:any){
 const target=toolTarget(tool)?.replace(/\s+/g,' ').trim();
 if(!target)return undefined;
 if(/^https?:\/\//i.test(target)){
  try{const url=new URL(target);return url.hostname.replace(/^www\./,'');}catch{}
 }
 if(/^(?:[A-Z]:[\\/]|\/)/i.test(target))return target.split(/[\\/]/).filter(Boolean).at(-1);
 return target.length>160?target.slice(0,157)+'…':target;
}

const ReasoningStep=memo(function ReasoningStep({text,summary,live,time}:{text:string;summary:boolean;live:boolean;time?:number}){
 const [expanded,setExpanded]=useState(false);
 const [opened,setOpened]=useState(false);
 const fullTextId=useId();
 const long=text.length>420;
 const preview=text.slice(0,420).trimEnd()+'…';
 return <li className="life-step" data-state={live?'active':'done'}>
  <span className="life-step-marker" aria-hidden="true"><ActivityGlyph kind="thinking" size={15}/></span>
  <div className="life-step-body">
   <div className="life-step-line"><strong>{summary?'Reasoning summary':'Thinking'}</strong>{time!==undefined&&<span className="life-step-meta">{toolDuration(time)}</span>}</div>
   <div className="life-reasoning">{long?<>
    <div className="life-content" data-open={!expanded} aria-hidden={expanded} inert={expanded}>
     <div className="life-content-inner"><p className="life-reasoning-preview">{preview}</p></div>
    </div>
    <button type="button" className="life-more" onClick={()=>{setOpened(true);setExpanded(!expanded);}} aria-expanded={expanded} aria-controls={fullTextId}>
     {expanded?'Show less':'Read reasoning'}
    </button>
    <div className="life-content" id={fullTextId} data-open={expanded} aria-hidden={!expanded} inert={!expanded}>
     <div className="life-content-inner">{opened&&<Markdown text={text}/>}</div>
    </div>
   </>:<Markdown text={text}/>}</div>
  </div>
 </li>;
});

function ToolStep({tool,now,active,stopped}:{tool:any;now:number;active:boolean;stopped:boolean}){
 const status=tool.result?.status;
 const state=status==='succeeded'?'done':status==='failed'?'error':status==='cancelled'||status==='interrupted'||stopped?'stopped':!active?'unknown':tool.phase==='running'?'active':'pending';
 const stateLabel={done:'Done',error:'Failed',stopped:'Stopped',active:'Running',pending:tool.phase==='preparing'?'Preparing':'Queued',unknown:'Result unavailable'}[state];
 const measured=elapsed(tool.startedAt,status?tool.finishedAt:active?now:undefined);
 const time=measured??(Number.isFinite(tool.result?.duration_ms)?tool.result.duration_ms:undefined);
 const target=toolTarget(tool);
 const context=conciseTarget(tool);
 const sources=activitySources([tool]);
 const outcome=tool.result?.error?.message??tool.result?.summary;
 const label=sources.some(source=>source.download)?'Fetched a source file':toolActivityLabel(tool.name??'tool',state==='done');
 return <li className="life-step" data-state={state}>
  <span className="life-step-marker" aria-hidden="true"><ToolIcon name={tool.name} size={15}/></span>
  <div className="life-step-body">
   <details className="life-tool-detail">
    <summary>
     <span className="life-tool-heading"><strong>{label}</strong>{context&&<small className="life-tool-context">{context}</small>}</span>
     <span className="life-step-meta">{(state!=='done'||time===undefined)&&<span className="life-tool-state">{stateLabel}</span>}{time!==undefined&&<span>{toolDuration(time)}</span>}</span>
     <span className="life-chevron"><ActivityGlyph kind="chevron" size={14}/></span>
    </summary>
    <div className="life-tool-content">
     {target&&target!==context&&<p>{target}</p>}
     {typeof outcome==='string'&&outcome!==target&&<p className={state==='error'?'life-tool-error':undefined}>{outcome}</p>}
     {sources.length>0&&<TimelineSources sources={sources}/>}
     {tool.name&&<code>{tool.name}</code>}
    </div>
   </details>
  </div>
 </li>;
}

function measuredProgress(loading:boolean,processing:boolean,progress:any){
 if(loading&&Number.isFinite(progress?.percent))return {value:Math.max(0,Math.min(100,progress.percent)),max:100,label:'Model weights loaded'};
 if(processing&&Number.isFinite(progress?.promptTokens)&&progress.promptTokens>0&&Number.isFinite(progress?.processedTokens)){
  const reused=Number.isFinite(progress.cachedTokens)?Math.max(0,Math.min(progress.promptTokens,progress.cachedTokens)):0;
  const max=progress.promptTokens-reused;
  if(max>0)return {value:Math.max(0,Math.min(max,progress.processedTokens-reused)),max,label:reused?'New prompt tokens processed':'Prompt tokens processed'};
 }
 return undefined;
}

export function ThinkingTimeline({message,rounds,tools,active,final,writing,turnPhase,turnStartedAt}:{
 message:any;rounds:any[];tools:any[];active:boolean;final:boolean;writing:boolean;
 turnPhase?:string;turnStartedAt?:string|number;
}){
 const [expanded,setExpanded]=useState(false);
 const [visited,setVisited]=useState(false);
 const [firstRound,setFirstRound]=useState(0);
 const [now,setNow]=useState(Date.now);
 const detailsId=useId();
 useEffect(()=>{
  if(!active)return;
  setNow(Date.now());
  const timer=setInterval(()=>setNow(Date.now()),1000);
  return ()=>clearInterval(timer);
 },[active]);

 const visibleFrom=Math.min(firstRound,Math.max(0,rounds.length-1));
 const latest=rounds.at(-1)??message;
 const result=final?(message.runStatus??message.status):'completed';
 const paused=turnPhase==='awaiting_approval'||turnPhase==='awaiting_answers'||turnPhase==='awaiting_answer';
 const currentTool=active?tools.filter(tool=>(!tool.messageId||tool.messageId===latest.id)&&!tool.result&&(tool.phase==='preparing'||tool.phase==='running')).at(-1):undefined;
 const state=active?(paused?'paused':turnPhase==='stopping'?'stopping':writing&&!currentTool?'writing':'active')
  :result==='failed'||final&&message.error?'error':['cancelled','interrupted'].includes(result)?'stopped':'done';
 const beginsTurn=rounds[0]?.id===(message.rounds?.[0]?.id??message.id);
 const startedAt=beginsTurn?(turnStartedAt??message.runStartedAt??rounds[0]?.createdAt):rounds[0]?.createdAt;
 const measuredEnds=[...rounds.map(round=>round.reasoningFinishedAt),...tools.map(tool=>tool.finishedAt)]
  .map(asTime).filter((value):value is number=>value!==undefined);
 const activityEndedAt=measuredEnds.length?Math.max(...measuredEnds):undefined;
 const liveTime=elapsed(startedAt,now);
 const workTime=elapsed(startedAt,!active&&final?message.runFinishedAt??activityEndedAt:activityEndedAt);
 const loading=['loading','loading_model','waiting_for_model'].includes(latest.engineStage);
 const processing=['prefill','processing','processing_prompt'].includes(latest.engineStage);
 const progress=latest.generationProgress;
 const progressDetail=!active?undefined:loading?progress?.stage:processing&&progress?prefillProgressLabel(progress):latest.engineStage==='tool_arguments'&&Number.isFinite(progress?.characters)?`${progress.characters.toLocaleString()} characters prepared`:undefined;
 const meter=active&&!paused?measuredProgress(loading,processing,progress):undefined;
 const reasoningRounds=rounds.filter(round=>round.reasoning?.trim());
 const hasDetails=tools.length>0||reasoningRounds.length>0||rounds.some(round=>round.reasoningFallback)||Boolean(progressDetail||meter);
 if(!hasDetails&&(state==='done'||state==='writing'))return null;

 const completedTool=tools[0]?.name;
 const singleAction=completedTool&&tools.every(tool=>tool.name===completedTool&&tool.result?.status==='succeeded');
 const measuredThinking=reasoningRounds.map(round=>elapsed(round.reasoningStartedAt,round.reasoningFinishedAt));
 const thinkingTime=measuredThinking.length>0&&measuredThinking.every(time=>time!==undefined)
  ?measuredThinking.reduce<number>((total,time)=>total+(time??0),0):undefined;
 const finishedTitle=!tools.length&&reasoningRounds.length?(thinkingTime===undefined?'Thinking':'Thought for '+duration(thinkingTime))
  :singleAction&&(!reasoningRounds.length||!final)?(completedTool==='web_fetch'&&activitySources(tools).some(source=>source.download)?'Fetched a source file':toolActivityLabel(completedTool,true))
  :workTime!==undefined?'Worked for '+duration(workTime):'Activity';
 const liveTitle=responsePhaseLabel(latest,turnPhase,currentTool);
 const liveHeader=active&&state!=='writing';
 const title=liveHeader?liveTitle:state==='error'?'Response failed':state==='stopped'?(latest.interruptionReason?'Response interrupted':'Stopped'):finishedTitle;
 const context=(!paused&&state==='active'&&currentTool?conciseTarget(currentTool):undefined)??progressDetail;
 const glyph=state==='error'?'alert':state==='stopped'||state==='stopping'?'stop'
  :paused?(turnPhase==='awaiting_approval'?'permission':'question')
  :currentTool?toolGlyph(currentTool.name??''):liveHeader?(latest.engineStage==='reasoning'?'thinking':'progress')
  :singleAction?toolGlyph(completedTool):reasoningRounds.length?'thinking':'tool';
 const toggle=()=>{
  if(!visited){setFirstRound(Math.max(0,rounds.length-5));setVisited(true);}
  setExpanded(!expanded);
 };
 const header=<>
  <span className="life-indicator" aria-hidden="true"><ActivityGlyph kind={glyph} size={16}/></span>
  <span className="life-headline">
   <span className="life-summary-line">
    <span className="life-title">{title}</span>
    {liveHeader&&liveTime!==undefined&&<span className="life-elapsed" aria-label={duration(liveTime)+' elapsed'}>{duration(liveTime)}</span>}
    {hasDetails&&<span className="life-chevron"><ActivityGlyph kind="chevron" size={14}/></span>}
   </span>
   {context&&<span className="life-context">{context}</span>}
  </span>
 </>;
 return <div className="thinking-block life-timeline" data-state={state} data-expanded={expanded}>
  <div className="life-summary">
   {hasDetails?<button type="button" className="life-header" aria-expanded={expanded} aria-controls={detailsId} onClick={toggle}>{header}</button>:<div className="thinking-status life-header">{header}</div>}
  </div>
  {final&&<span className="life-announcement" role="status">{active?liveTitle:title}</span>}
  {meter&&!expanded&&<progress className="life-progress" value={meter.value} max={meter.max} aria-label={meter.label}/>}
  <div className="life-content" id={detailsId} data-open={hasDetails&&expanded}
   inert={!hasDetails||!expanded} aria-hidden={!hasDetails||!expanded}>
   <div className="life-content-inner">
   {visited&&<>
    {visibleFrom>0&&<button type="button" className="life-more life-history" onClick={()=>setFirstRound(0)}>Show earlier activity</button>}
    <ol className="life-steps" aria-label="LifeTool timeline">
    {rounds.slice(visibleFrom).map((round:any,index:number)=>{
     const last=index+visibleFrom===rounds.length-1;
     const reasoningLive=last&&active&&latest.engineStage==='reasoning'&&!currentTool&&state==='active';
     const reasoningTime=elapsed(round.reasoningStartedAt,round.reasoningFinishedAt??(reasoningLive?now:undefined));
     return <TimelineRound key={round.id} round={round} reasoningTime={reasoningTime} reasoningLive={reasoningLive}
      tools={tools.filter(tool=>tool.messageId?tool.messageId===round.id:last)} now={now} active={active} stopped={state==='stopped'||state==='error'}/>;
    })}
    {(progressDetail||meter)&&<li className="life-step" data-state="active"><span className="life-step-marker" aria-hidden="true"><ActivityGlyph kind="progress" size={15}/></span><div className="life-step-body">
     <strong>{responsePhaseLabel(latest)}</strong>{progressDetail&&<p>{progressDetail}</p>}
     {meter&&<progress className="life-progress" value={meter.value} max={meter.max} aria-label={meter.label}/>}
    </div></li>}
   </ol></>}
   </div>
  </div>
 </div>;
}

function TimelineRound({round,reasoningTime,reasoningLive,tools,now,active,stopped}:{
 round:any;reasoningTime?:number;reasoningLive:boolean;tools:any[];now:number;active:boolean;stopped:boolean;
}){
 const promptTime=round.usage?.prompt_eval_seconds;
 const groups:any[][]=[];
 for(const tool of tools){
  const previous=groups.at(-1);
  const searched=tool.name==='web_search'&&tool.result?.status==='succeeded';
  if(searched&&previous?.[0].name==='web_search'&&previous[0].result?.status==='succeeded')previous.push(tool);
  else groups.push([tool]);
 }
 return <>
  {typeof promptTime==='number'&&promptTime>0&&<li className="life-step" data-state="done"><span className="life-step-marker" aria-hidden="true"><ActivityGlyph kind="files" size={15}/></span><div className="life-step-body life-step-line"><strong>Processed prompt</strong><span className="life-step-meta">{toolDuration(promptTime*1000)}</span></div></li>}
  {round.reasoningFallback&&<li className="life-step" data-state="done">
   <span className="life-step-marker" aria-hidden="true"><ActivityGlyph kind="thinking" size={15}/></span>
   <div className="life-step-body"><strong>Used provider defaults</strong><p>The request was retried without the selected thinking setting.</p></div>
  </li>}
  {round.reasoning?.trim()&&<ReasoningStep text={round.reasoning} summary={round.reasoningMode==='summary'} live={reasoningLive} time={reasoningTime}/>}
  {groups.map((group,index)=>group.length===1
   ?<ToolStep key={group[0].callId??index} tool={group[0]} now={now} active={active} stopped={stopped}/>
   :<li className="life-step" key={group[0].callId??index} data-state="done">
    <span className="life-step-marker" aria-hidden="true"><ActivityGlyph kind="web" size={15}/></span>
    <details className="life-tool-detail life-tool-group">
     <summary><strong>Searched the web</strong><span className="life-step-meta">{group.length} searches</span><span className="life-chevron"><ActivityGlyph kind="chevron" size={14}/></span></summary>
     <ol className="life-tool-substeps" aria-label="Web searches">
      {group.map((tool,i)=><ToolStep key={tool.callId??i} tool={tool} now={now} active={active} stopped={stopped}/>)}
     </ol>
    </details>
   </li>)}
 </>;
}
