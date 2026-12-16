type ResponsePhase={
 renderKey:string;
 content:string;
 preamble:boolean;
 workRounds:any[];
 toolMessageIds:string[];
 questionBoundary?:boolean;
};

export function responsePhases(message:any,activities:any[]=[],questionMessageId?:string):ResponsePhase[]{
 const phases:ResponsePhase[]=[];
 for(const round of message.rounds??[message]){
  const actions=activities.filter(item=>item.messageId===round.id);
  const questionBoundary=round.id===questionMessageId||actions.some(item=>item.name==='ask_user');
  const hasTools=questionBoundary||round.tool_calls?.length||actions.length;
  const preamble=Boolean(round.content?.trim()&&hasTools);
  const work={renderKey:round.id,content:round.content??'',preamble:false,workRounds:[round],toolMessageIds:[round.id],questionBoundary};
  // Keep assistant updates between work blocks in the order they appeared.
  const parts=preamble
   ?[{renderKey:round.id,content:round.content,preamble:true,workRounds:[],toolMessageIds:[]},
     {...work,renderKey:round.id+'-tools',content:''}]
   :[work];
  for(const part of parts){
   const pending=phases.at(-1);
   if(pending&&!pending.content&&!pending.questionBoundary){
    pending.content=part.content;
    pending.preamble=part.preamble;
    pending.questionBoundary='questionBoundary' in part&&part.questionBoundary;
    pending.workRounds.push(...part.workRounds);
    pending.toolMessageIds.push(...part.toolMessageIds);
   }else phases.push(part);
  }
 }
 return phases;
}
