import {contextBudgetChars} from './token-budget.ts';
/** Trim schemas only when a very small (<16k) context window cannot hold all tools. */
export function budgetTools(tools:any[],context?:number,request='',discovered=new Set<string>()){
 if(!context)return tools;
 const budget=Math.floor(contextBudgetChars(context)*(context<16384?.45:.55));
 if(JSON.stringify(tools).length<=budget)return tools;
 const words=request.toLowerCase().match(/[a-z_]{3,}/g)??[];
 const corePriority=new Set(['runtime_capabilities','ask_user','artifact_save','files_read','files_write','web_search','memory_save']);
 const score=(tool:any)=>corePriority.has(tool.function.name)?1000:discovered.has(tool.function.name)?500:words.reduce((sum,word)=>sum+(tool.function.name.includes(word)?20:0),0);
 const ranked=tools.map((tool,index)=>({tool,index,score:score(tool)})).sort((a,b)=>b.score-a.score||a.index-b.index);
 let used=2;const selected=new Set<string>();for(const {tool} of ranked){const size=JSON.stringify(tool).length+1;if(used+size<=budget){selected.add(tool.function.name);used+=size;}}
 return tools.filter(tool=>selected.has(tool.function.name));
}
