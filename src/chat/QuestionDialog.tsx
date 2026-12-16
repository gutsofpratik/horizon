import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {QuestionAnswers} from '../../packages/contracts/src/index';
import {ActivityGlyph} from '../activity/ToolIcon';
import {api} from '../app/api';

export type QuestionItem={id:string;question:string;multiSelect?:boolean;options?:{label:string;description?:string}[]};
export type QuestionRequest={
 id:string;runId:string;conversationId?:string;messageId?:string;questions:QuestionItem[];
 status?:string;answers?:QuestionAnswers;
};

export function QuestionReceipt({questions,answers}:{questions:QuestionItem[];answers:QuestionAnswers}){
 const items=questions.flatMap(item=>{
  const answer=answers[item.id];
  return (Array.isArray(answer)?answer.length:typeof answer==='string'&&answer.trim())?[{...item,answer}]:[];
 });
 if(!items.length)return null;
 return <section className="interaction-card interaction-receipt" aria-label={items.length===1?'Your answer':'Your answers'}>
  <header className="interaction-heading">
   <span className="interaction-icon"><ActivityGlyph kind="answer" size={19}/></span>
   <strong>{items.length===1?'You answered':'You answered '+items.length+' questions'}</strong>
  </header>
  <dl className="answer-receipt-list">{items.map(item=><div key={item.id}>
   <dt>{item.question}</dt><dd>{Array.isArray(item.answer)?<ul>{item.answer.map(choice=><li key={choice}>{choice}</li>)}</ul>:item.answer}</dd>
  </div>)}</dl>
 </section>;
}

export function QuestionDialog({question,onAnswered,onCancel}:{
 question:QuestionRequest;onAnswered:(answers:QuestionAnswers)=>void;onCancel:()=>void|Promise<void>;onError?:(message:string)=>void;
}){
 const id=useId();
 const legend=useRef<HTMLLegendElement>(null);
 const focusQuestion=useRef(false);
 const [choices,setChoices]=useState<Record<string,string[]>>({});
 const [custom,setCustom]=useState<Record<string,string>>({});
 const [step,setStep]=useState(0);
 useLayoutEffect(()=>{if(focusQuestion.current){focusQuestion.current=false;legend.current?.focus();}},[step]);
 const [busy,setBusy]=useState<'sending'|'cancelling'>();
 const [error,setError]=useState('');
 const questions=question.questions??[];
 const item=questions[step];
 if(!item)return null;
 const next=step<questions.length-1;
 const selected=choices[item.id]??[];
 const canSubmit=Boolean(selected.length||custom[item.id]?.trim());
 const changeStep=(index:number)=>{focusQuestion.current=true;setError('');setStep(index);};
 const submit=async()=>{
  if(busy||!canSubmit)return;
  if(next){changeStep(step+1);return;}
  const answers:QuestionAnswers=Object.fromEntries(questions.map(question=>[question.id,
   question.multiSelect&&choices[question.id]?.length?choices[question.id]:choices[question.id]?.[0]??custom[question.id]??'']));
  setBusy('sending');
  setError('');
  try{
   await api('/runs/'+question.runId+'/question',{method:'POST',body:JSON.stringify({questionId:question.id,answers})});
   onAnswered(answers);
  }catch(failure){
   setError((failure as Error).message);
   setBusy(undefined);
  }
 };
 const cancel=async()=>{
  setBusy('cancelling');
  setError('');
  try{await onCancel();}
  catch(failure){setError((failure as Error).message);}
  finally{setBusy(undefined);}
 };
 return <form className="interaction-card interaction-question" aria-label="Assistant question" onSubmit={event=>{event.preventDefault();void submit();}}>
  <header className="interaction-heading">
   <span className="interaction-icon"><ActivityGlyph kind="question" size={19}/></span>
   <strong>Ask User</strong>
   {questions.length>1&&<span className="interaction-meta">Question {step+1} of {questions.length}</span>}
  </header>
  <fieldset className="interaction-fieldset" key={item.id} disabled={Boolean(busy)}>
   <legend ref={legend} tabIndex={-1}>{item.question}</legend>
   {item.multiSelect&&<p className="interaction-choice-hint">Select all that apply.</p>}
   <div className="interaction-options">{(item.options??[]).map(option=>{
    const checked=selected.includes(option.label);
    return <label key={option.label} className="interaction-option">
     <input type={item.multiSelect?'checkbox':'radio'} name={id+'-'+item.id} value={option.label} checked={checked}
      onChange={event=>{
       const nowChecked=event.target.checked;
       setChoices(previous=>({...previous,[item.id]:!item.multiSelect?[option.label]:
        nowChecked?[...(previous[item.id]??[]),option.label]:(previous[item.id]??[]).filter(label=>label!==option.label)}));
       setCustom(previous=>({...previous,[item.id]:''}));
      }}/>
     <span className="interaction-option-mark" aria-hidden="true"/>
     <span><strong>{option.label}</strong>{option.description&&<small>{option.description}</small>}</span>
    </label>;
   })}</div>
   <label className="interaction-custom">
    <span>Or write your own answer</span>
    <textarea rows={2} maxLength={2000} value={custom[item.id]??''} onChange={event=>{
     const value=event.target.value;
     setCustom(previous=>({...previous,[item.id]:value}));
     setChoices(previous=>({...previous,[item.id]:[]}));
    }}/>
   </label>
  </fieldset>
  {error&&<p className="interaction-error" role="alert">{error}</p>}
  <footer className="interaction-actions">
   <button type="button" className="interaction-secondary" disabled={Boolean(busy)}
    onClick={()=>step>0?changeStep(step-1):void cancel()}>{step>0?'Back':busy==='cancelling'?'Cancelling…':'Cancel response'}</button>
   <button type="submit" className="interaction-primary" disabled={Boolean(busy)||!canSubmit}>
    {busy==='sending'?'Sending…':next?'Continue':questions.length===1?'Send answer':'Send answers'}
   </button>
  </footer>
 </form>;
}

export function AskUserResults({tools}:{tools:any[]}){
 return <>{tools.map(tool=>{
  if(tool.name!=='ask_user'||!tool.result)return null;
  const data=tool.result.data;
  const from=Array.isArray(data?.questions)&&data.questions.length?data.questions:tool.arguments?.questions;
  if(tool.result.status==='succeeded'&&Array.isArray(from)&&data?.answers&&typeof data.answers==='object'){
   const questions=from.filter(item=>typeof item?.id==='string'&&typeof item?.question==='string') as QuestionItem[];
   return <QuestionReceipt key={tool.callId} questions={questions} answers={data.answers}/>;
  }
  if(tool.result.status==='cancelled'||tool.result.error?.code==='CANCELLED')return <div key={tool.callId} className="interaction-cancelled">
   <ActivityGlyph kind="question"/>Question cancelled
  </div>;
  return null;
 })}</>;
}
