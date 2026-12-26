/** Base64 pixels are an image channel, not millions of text tokens. This is an
 * estimate only; provider/worker token measurements remain authoritative. */
export function contextCharacters(messages:any[]){
 let imageCount=0;
 const text=JSON.stringify(messages.map(({images,...message}:any)=>{imageCount+=images?.length??0;return message;}));
 return text.length+imageCount*1536*3;
}
/** Code, JSON tool calls, and chat templates tokenize denser (~2.0-2.5 chars/token)
 * than plain prose (~3.5-4). Use a conservative multiplier when fitting context. */
export function contextBudgetChars(tokens:number){
 return Math.max(256,Math.floor(tokens*2.4));
}
export function estimateTokenCount(characters:number){
 return Math.ceil(Math.max(0,characters)/2.4);
}
export function parseContextOverflowError(message:string):{actual?:number;limit?:number}|null{
 const lmMatch=message.match(/(\d+)\s*tokens?\s+exceeds\s+(?:the\s+)?(\d+)[- ]token\s+context/i);
 if(lmMatch)return {actual:Number(lmMatch[1]),limit:Number(lmMatch[2])};
 const openaiMatch=message.match(/maximum context length is\s*(\d+)\s*tokens[\s\S]*?(?:requested|resulted in)\s*(\d+)\s*tokens/i);
 if(openaiMatch)return {limit:Number(openaiMatch[1]),actual:Number(openaiMatch[2])};
 if(/message too long|context[_ ]length[_ ]exceeded|exceeds(?: the)? context (?:window|limit|size)|prompt is too long/i.test(message))return {};
 return null;
}

/** Stop obvious generation loops without inspecting or interrupting tool arguments. */
export function hasRunawayOutput(content:string){
 const tail=content.slice(-3200);
 if(/([\p{So}\p{Sk}])(?:[ \t]*\1){79,}[ \t]*$/u.test(tail.slice(-512)))return true;
 const limit=Math.min(800,Math.floor(tail.length/4));
 for(let period=48;period<=limit;period++){
  const start=tail.length-period;
  if(tail[start]!==tail[start-period]||tail[start]!==tail[start-2*period]||tail[start]!==tail[start-3*period])continue;
  const block=tail.slice(start);
  if(tail.slice(start-period,start)===block&&tail.slice(start-2*period,start-period)===block&&tail.slice(start-3*period,start-2*period)===block&&/\p{L}/u.test(block))return true;
 }
 return false;
}
