export function modelEffortLevels(model:any):string[]{
 if(Array.isArray(model?.effortLevels)&&model.effortLevels.length)return model.effortLevels;
 if(model?.capabilities?.includes('thinking')||['native','summary'].includes(model?.reasoningMode))return ['none','low','medium','high'];
 return [];
}

const effortOrder=['none','minimal','low','medium','high','xhigh'];

export function modelReasoningEffort(levels:string[],effort?:string,thinking?:boolean){
 if(!levels.length)return undefined;
 const requested=effort??(thinking?'medium':'none');
 if(levels.includes(requested))return requested;
 const index=effortOrder.indexOf(requested);
 if(index<0)return levels.includes('medium')?'medium':levels[0];
 return [...levels].sort((left,right)=>Math.abs(effortOrder.indexOf(left)-index)-Math.abs(effortOrder.indexOf(right)-index))[0];
}
