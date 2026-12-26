import {z} from 'zod';
import {readFile,writeFile,rename,mkdir,stat} from 'node:fs/promises';
import {dirname,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ToolError,type ToolRegistry,type ToolContext} from './registry.ts';
import {safePath,workspaceRoot,registerFile,projectKey} from './files.ts';
import {calculate} from './calculate.ts';

const path=z.string().min(1).max(500);
const cell=z.union([z.string().max(32000),z.number(),z.boolean(),z.null()]);
const row=z.record(z.string().min(1).max(200),cell);
type Row=Record<string,string|number|boolean|null>;

export function parseCsv(text:string):Row[]{
 const matrix:string[][]=[];
 let fields:string[]=[],field='',state:'plain'|'quoted'|'closed'='plain',lastRowWasBlank=false;
 const endField=()=>{
  fields.push(field);
  field='';
  state='plain';
 };
 const endRow=()=>{
  lastRowWasBlank=!fields.length&&!field&&state==='plain';
  endField();
  matrix.push(fields);
  fields=[];
 };
 for(let i=text.charCodeAt(0)===0xfeff?1:0;i<text.length;i++){
  const char=text[i];
  if(state==='quoted'){
   if(char!=='"')field+=char;
   else if(text[i+1]==='"'){field+='"';i++;}
   else state='closed';
  }else if(char===',')endField();
  else if(char==='\r'||char==='\n'){
   if(char==='\r'&&text[i+1]==='\n')i++;
   endRow();
  }else if(state==='closed')throw new ToolError('INVALID_CSV','Unexpected text after a closing CSV quote');
  else if(char==='"'){
   if(field)throw new ToolError('INVALID_CSV','Unexpected quote in CSV field');
   state='quoted';
  }else field+=char;
 }
 if(state==='quoted')throw new ToolError('INVALID_CSV','CSV has an unclosed quoted field');
 if(field||fields.length||state==='closed')endRow();
 if(lastRowWasBlank&&matrix.length>1)matrix.pop();
 const header=matrix.shift()??[];
 if(!header.length||header.length>200||header.some(name=>!name||name.length>200)||new Set(header).size!==header.length){
  throw new ToolError('INVALID_CSV','CSV needs 1–200 unique nonempty column names');
 }
 if(matrix.length>10000)throw new ToolError('DATA_TOO_LARGE','CSV exceeds 10,000 rows');
 return matrix.map((fields,index)=>{
  if(fields.length!==header.length)throw new ToolError('INVALID_CSV','CSV row '+(index+2)+' has '+fields.length+' cells; expected '+header.length);
  return Object.fromEntries(header.map((name,i)=>[name,fields[i]]));
 });
}

export function csv(rows:Row[]){
 const header=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 if(header.length>200)throw new ToolError('DATA_TOO_LARGE','CSV exceeds 200 columns');
 const encode=(value:unknown)=>{
  const text=value==null?'':String(value);
  return /[",\r\n]/.test(text)||(!text&&header.length===1)?'"'+text.replaceAll('"','""')+'"':text;
 };
 return [header.map(encode).join(','),...rows.map(row=>header.map(name=>encode(row[name])).join(','))].join('\r\n')+'\r\n';
}

function joinedColumns(left:Row[],right:Row[],key:string){
 const leftColumns=new Set(left.flatMap(row=>Object.keys(row)));
 const rightColumns=new Set(right.flatMap(row=>Object.keys(row)));
 rightColumns.delete(key);
 const reserved=new Set([...leftColumns,...rightColumns]);
 return new Map([...rightColumns].map(column=>{
  if(!leftColumns.has(column))return [column,column];
  const base='right_'+column;
  let name=base;
  for(let suffix=2;reserved.has(name);suffix++)name=base+'_'+suffix;
  reserved.add(name);
  return [column,name];
 }));
}
async function textFile(ctx:ToolContext,input:string){const file=await safePath(workspaceRoot(ctx),input);if((await stat(file)).size>2*1024*1024)throw new ToolError('DATA_TOO_LARGE','Data file exceeds 2 MiB');return readFile(file,'utf8');}
async function records(ctx:ToolContext,input:string):Promise<Row[]>{const text=await textFile(ctx,input);let result:unknown;if(extname(input).toLowerCase()==='.csv')result=parseCsv(text);else{try{result=JSON.parse(text);}catch{throw new ToolError('INVALID_JSON','JSON file cannot be parsed');}}if(!Array.isArray(result)||result.length>10000||result.some(value=>!value||typeof value!=='object'||Array.isArray(value)))throw new ToolError('INVALID_DATA','Expected an array of at most 10,000 objects');return result as Row[];}
async function save(ctx:ToolContext,input:string,content:string,type:string){if(Buffer.byteLength(content)>2*1024*1024)throw new ToolError('DATA_TOO_LARGE','Output exceeds 2 MiB');const file=await safePath(workspaceRoot(ctx),input);await mkdir(dirname(file),{recursive:true});const temporary=file+'.'+randomUUID()+'.tmp';try{await writeFile(temporary,content);await rename(temporary,file);}catch(error){await import('node:fs/promises').then(fs=>fs.rm(temporary,{force:true}));throw error;}const registered=await registerFile(ctx.app,file,projectKey(ctx),type);return {path:input,files:[registered]};}
function numeric(value:Row[string]|undefined){
 if(typeof value==='number')return value;
 if(typeof value==='string'&&value.trim()!=='')return Number(value);
 return Number.NaN;
}

function shown(rows:Row[]){return {rows:rows.slice(0,1000),count:rows.length,truncated:rows.length>1000};}

export function registerDataTools(registry:ToolRegistry){
 registry.register({name:'data_read_csv',capability:'workspace-file',description:'Parse a bounded workspace CSV, including quoted commas and newlines.',input:z.object({path}).strict(),handler:async(args,ctx)=>shown(parseCsv(await textFile(ctx,args.path)))});
 registry.register({name:'data_read_json',capability:'workspace-file',description:'Read a bounded workspace JSON file.',input:z.object({path}).strict(),handler:async(args,ctx)=>{try{return {value:JSON.parse(await textFile(ctx,args.path))};}catch(error){if(error instanceof SyntaxError)throw new ToolError('INVALID_JSON','JSON file cannot be parsed');throw error;}}});
 registry.register({name:'data_write_csv',capability:'workspace-file',description:'Write a real CSV file from up to 5,000 structured records.',input:z.object({path,rows:z.array(row).max(5000)}).strict(),handler:(args,ctx)=>save(ctx,args.path,csv(args.rows),'text/csv')});
 registry.register({name:'data_write_json',capability:'workspace-file',description:'Write a real JSON file in the workspace.',input:z.object({path,value:z.json()}).strict(),handler:(args,ctx)=>save(ctx,args.path,JSON.stringify(args.value,null,2)+'\n','application/json')});
 registry.register({name:'data_filter',capability:'workspace-file',description:'Select CSV or JSON records by a field comparison.',input:z.object({path,field:z.string().min(1).max(200),operator:z.enum(['eq','ne','contains','gt','gte','lt','lte']),value:cell}).strict(),handler:async(args,ctx)=>{const rows=await records(ctx,args.path);return shown(rows.filter(row=>{const value=row[args.field];if(value===undefined)return false;const left=String(value??''),right=String(args.value??'');switch(args.operator){case 'eq':return left===right;case 'ne':return left!==right;case 'contains':return left.toLowerCase().includes(right.toLowerCase());default:{const a=numeric(value),b=numeric(args.value);if(!Number.isFinite(a)||!Number.isFinite(b))return false;return args.operator==='gt'?a>b:args.operator==='gte'?a>=b:args.operator==='lt'?a<b:a<=b;}}}));}});
 registry.register({name:'data_sort',capability:'workspace-file',description:'Sort CSV or JSON records by one field.',input:z.object({path,field:z.string().min(1).max(200),direction:z.enum(['asc','desc']).default('asc'),numeric:z.boolean().default(false)}).strict(),handler:async(args,ctx)=>{const rows=await records(ctx,args.path);const sign=args.direction==='desc'?-1:1;rows.sort((a,b)=>sign*(args.numeric?(Number(a[args.field])||0)-(Number(b[args.field])||0):String(a[args.field]??'').localeCompare(String(b[args.field]??''))));return shown(rows);}});
 registry.register({
  name:'data_aggregate',capability:'workspace-file',
  description:'Count or aggregate CSV or JSON rows by group. For reconciliation, positive_only excludes nonpositive or invalid values in field, then distinct_by keeps the first remaining row for each key across all groups. When either option is supplied, get accepted, excluded and duplicate counts and the overall value alongside the group totals.',
  input:z.object({path,group_by:z.string().min(1).max(200),field:z.string().min(1).max(200).optional(),operation:z.enum(['count','sum','avg','min','max']),positive_only:z.boolean().optional(),distinct_by:z.string().min(1).max(200).optional()}).strict(),
  handler:async(args,ctx)=>{
   if((args.operation!=='count'||args.positive_only)&&!args.field)throw new ToolError('FIELD_REQUIRED','A numeric field is required for this aggregation');
   const rows=await records(ctx,args.path);
   const reconciled=Boolean(args.positive_only||args.distinct_by);
   if(reconciled&&rows.length){
    const columns=new Set(rows.flatMap(Object.keys));
    for(const field of [args.group_by,args.field,args.distinct_by])if(field&&!columns.has(field))throw new ToolError('FIELD_NOT_FOUND','The source has no column named '+field);
   }
   const groups=new Map<string,{count:number,sum:number,min:number,max:number}>();
   const seen=new Set<string>();
   const overall={count:0,sum:0,min:Infinity,max:-Infinity};
   const value=(group:typeof overall)=>{
    if(args.operation==='count')return group.count;
    if(args.operation==='sum')return group.sum;
    if(!group.count)return null;
    if(args.operation==='avg')return group.sum/group.count;
    return args.operation==='min'?group.min:group.max;
   };
   let excluded=0,duplicates=0;
   for(const row of rows){
    const number=args.field?numeric(row[args.field]):Number.NaN;
    if(args.positive_only&&(!Number.isFinite(number)||number<=0)||args.operation!=='count'&&!Number.isFinite(number)){
     excluded++;
     continue;
    }
    if(args.distinct_by){
     const id=row[args.distinct_by];
     if(id==null||String(id).trim()===''){excluded++;continue;}
     const key=String(id);
     if(seen.has(key)){duplicates++;continue;}
     seen.add(key);
    }
    const key=String(row[args.group_by]??'');
    const group=groups.get(key)??{count:0,sum:0,min:Infinity,max:-Infinity};
    for(const bucket of [group,overall]){
     bucket.count++;
     if(args.operation!=='count'){bucket.sum+=number;bucket.min=Math.min(bucket.min,number);bucket.max=Math.max(bucket.max,number);}
    }
    groups.set(key,group);
   }
   const result=shown([...groups].map(([key,group])=>({[args.group_by]:key,value:value(group),count:group.count})));
   return reconciled?{...result,totals:{input_rows:rows.length,accepted_rows:overall.count,excluded_rows:excluded,duplicate_rows:duplicates,value:value(overall)}}:result;
  },
 });
 registry.register({name:'data_join',capability:'workspace-file',description:'Join two bounded CSV or JSON tables by an exact shared key.',input:z.object({left:path,right:path,key:z.string().min(1).max(200),kind:z.enum(['inner','left']).default('inner')}).strict(),handler:async(args,ctx)=>{
  const left=await records(ctx,args.left),right=await records(ctx,args.right);
  const columns=joinedColumns(left,right,args.key);
  const index=new Map<string,Row[]>();
  for(const row of right){
   const key=String(row[args.key]??'');
   if(!index.has(key))index.set(key,[]);
   index.get(key)!.push(row);
  }
  const joined:Row[]=[];
  for(const row of left){
   const matches=index.get(String(row[args.key]??''))??[];
   if(!matches.length&&args.kind==='left')joined.push({...row});
   for(const match of matches){
    const rightFields=Object.entries(match).filter(([key])=>columns.has(key));
    joined.push({...row,...Object.fromEntries(rightFields.map(([key,value])=>[columns.get(key)!,value]))});
   }
   if(joined.length>10000)throw new ToolError('DATA_TOO_LARGE','Join exceeds 10,000 rows');
  }
  return shown(joined);
 }});
 registry.register({name:'data_clean',capability:'workspace-file',description:'Trim text fields, convert blank strings to null, and optionally remove duplicate records.',input:z.object({path,trim:z.boolean().default(true),blank_to_null:z.boolean().default(true),deduplicate:z.boolean().default(false)}).strict(),handler:async(args,ctx)=>{const cleaned=(await records(ctx,args.path)).map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>{let next=value;if(typeof next==='string'&&args.trim)next=next.trim();if(next===''&&args.blank_to_null)next=null;return [key,next];})));const seen=new Set<string>();const rows=args.deduplicate?cleaned.filter(row=>{const key=JSON.stringify(row);if(seen.has(key))return false;seen.add(key);return true;}):cleaned;return shown(rows);}});
 registry.register({name:'data_validate',capability:'workspace-file',description:'Validate required columns and numeric or text field types in bounded CSV/JSON records.',input:z.object({path,required:z.array(z.string().min(1).max(200)).max(200).default([]),types:z.record(z.string(),z.enum(['number','string','boolean'])).default({})}).strict(),handler:async(args,ctx)=>{const rows=await records(ctx,args.path),issues:{row:number;field:string;problem:string}[]=[];let issueCount=0;const addIssue=(issue:{row:number;field:string;problem:string})=>{issueCount++;if(issues.length<100)issues.push(issue);};rows.forEach((row,index)=>{for(const field of args.required)if(row[field]===undefined||row[field]===null||row[field]==='')addIssue({row:index+1,field,problem:'required value missing'});for(const [field,type] of Object.entries(args.types)){const value=row[field];if(value===undefined||value===null||value==='')continue;const valid=type==='number'?Number.isFinite(numeric(value)):type==='boolean'?value===true||value===false||value==='true'||value==='false':typeof value==='string';if(!valid)addIssue({row:index+1,field,problem:'expected '+type});}});return {valid:issueCount===0,issue_count:issueCount,issues};}});
 registry.register({name:'data_calculate',capability:'conversation',description:'Calculate numeric arithmetic, constants and safe math functions without running code.',input:z.object({expression:z.string().min(1).max(500)}).strict(),handler:args=>({result:calculate(args.expression)})});
 registry.register({name:'data_convert',capability:'workspace-file',description:'Convert a bounded workspace CSV to JSON records or a JSON record array to CSV.',input:z.object({source:path,output:path,format:z.enum(['csv','json'])}).strict(),handler:async(args,ctx)=>{const rows=await records(ctx,args.source);return save(ctx,args.output,args.format==='csv'?csv(rows):JSON.stringify(rows,null,2)+'\n',args.format==='csv'?'text/csv':'application/json');}});
}
