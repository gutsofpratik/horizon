export type Calendar={kind:'once';at:string}|{kind:'interval';seconds:number}|{kind:'cron';expression:string;timeZone:string};
function field(text:string,min:number,max:number){const values=new Set<number>();for(const part of text.split(',')){const [range,stepText]=part.split('/');if(part.split('/').length>2)throw new Error('Invalid cron field');const step=stepText===undefined?1:Number(stepText);if(!Number.isInteger(step)||step<1||step>max-min+1)throw new Error('Invalid cron step');const pair=range==='*'?[min,max]:range.includes('-')?range.split('-').map(Number):[Number(range),Number(range)];if(pair.length!==2||pair.some(v=>!Number.isInteger(v))||pair[0]<min||pair[1]>max||pair[0]>pair[1])throw new Error('Cron field out of range');for(let n=pair[0];n<=pair[1];n+=step)values.add(n);}return values;}
export function cronFields(expression:string){const fields=expression.trim().split(/\s+/);if(fields.length!==5)throw new Error('Use five-field cron: minute hour day month weekday');return {minute:field(fields[0],0,59),hour:field(fields[1],0,23),day:field(fields[2],1,31),month:field(fields[3],1,12),weekday:field(fields[4],0,7),anyDay:fields[2]==='*',anyWeekday:fields[4]==='*'};}
export function sameCalendar(left:Calendar,right:Calendar){
 if(left.kind==='once'&&right.kind==='once')return Date.parse(left.at)===Date.parse(right.at);
 if(left.kind==='interval'&&right.kind==='interval')return left.seconds===right.seconds;
 if(left.kind==='cron'&&right.kind==='cron')return left.timeZone===right.timeZone&&left.expression.trim().split(/\s+/).join(' ')===right.expression.trim().split(/\s+/).join(' ');
 return false;
}

/** UTC occurrences preserve timezone/DST behavior; duplicated wall minutes have distinct IDs. */
export async function nextOccurrence(calendar:Calendar,after:number):Promise<string|null>{
 if(calendar.kind==='once'){const at=Date.parse(calendar.at);if(!Number.isFinite(at))throw new Error('Invalid date');return at>after?new Date(at).toISOString():null;}
 if(calendar.kind==='interval')return new Date(after+calendar.seconds*1000).toISOString();
 const f=cronFields(calendar.expression),format=new Intl.DateTimeFormat('en-US',{timeZone:calendar.timeZone,minute:'2-digit',hour:'2-digit',day:'numeric',month:'numeric',weekday:'short',hourCycle:'h23'}),days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const monthLengths=[31,29,31,30,31,30,31,31,30,31,30,31];
 if(f.anyWeekday&&!f.anyDay&&![...f.month].some(month=>[...f.day].some(day=>day<=monthLengths[month-1])))throw new Error('Selected days do not exist in any of the selected months');
 const local=(at:number)=>Object.fromEntries(format.formatToParts(at).map(part=>[part.type,part.value]));
 const matchesDate=(parts:ReturnType<typeof local>)=>{
  if(!f.month.has(Number(parts.month)))return false;
  const day=f.day.has(Number(parts.day)),weekday=days.indexOf(parts.weekday);
  const week=f.weekday.has(weekday)||weekday===0&&f.weekday.has(7);
  return f.anyDay?week:f.anyWeekday?day:day||week;
 };
 const minute=60000,hour=60*minute;
 const start=Math.floor(after/minute)*minute+minute;
 // Gregorian leap days can be eight years apart at a non-leap century.
 const limit=start+8*366*24*hour;
 for(let from=start,windows=0;from<limit;windows++){
  if(windows%256===0)await new Promise<void>(resolve=>setImmediate(resolve));
  const end=Math.min(limit,(Math.floor(from/hour)+1)*hour);
  const first=local(from),last=local(end-minute);
  const sameDate=first.month===last.month&&first.day===last.day&&first.weekday===last.weekday;
  if(!sameDate||matchesDate(first)){
   for(let cursor=from;cursor<end;cursor+=minute){
    const parts=cursor===from?first:local(cursor);
    if(f.minute.has(Number(parts.minute))&&f.hour.has(Number(parts.hour))&&matchesDate(parts))return new Date(cursor).toISOString();
   }
  }
  from=end;
 }
 throw new Error('Cron has no supported occurrence in the next eight years');
}
