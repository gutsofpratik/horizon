import {copyFile,lstat,mkdir,mkdtemp,open,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {basename,extname,join,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {fault,processEnv,root,run,scoped} from './common.mjs';

const mime={
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 xlsm:'application/vnd.ms-excel.sheet.macroEnabled.12',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 pdf:'application/pdf',md:'text/markdown',html:'text/html',csv:'text/csv',png:'image/png',
};
const extension=path=>extname(path).slice(1).toLowerCase();
const safeName=(name,fallback)=>basename(String(name??'').replaceAll('\\','/'))
 .replace(/[\x00-\x1f\x7f<>:"|?*]/g,'_').replace(/^[. ]+|[. ]+$/g,'').slice(0,180)||fallback;
const escape=text=>String(text??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);

function legacyHtml(args){
 const blocks=args.blocks.map(block=>{
  if(block.type==='table'){
   const rows=(block.rows??[]).map(row=>'<tr>'+row.map(cell=>'<td>'+escape(cell)+'</td>').join('')+'</tr>');
   return rows.length?'<table><tbody>'+rows.join('')+'</tbody></table>':'';
  }
  const tag=block.type==='heading'?'h2':'p';
  return '<'+tag+'>'+escape(block.text).replace(/\r?\n/g,'<br>')+'</'+tag+'>';
 });
 return '<h1>'+escape(args.title)+'</h1>'+blocks.join('');
}

function titleSlides(slides){
 const textarea=(slide,text,y,cy,fontSize,bold)=>({
  op:'addElement',target:{slide},kind:'textbox',offset:{x:560000,y,cx:8000000,cy},
  bodyPr:{autoFit:'shrink'},paragraphs:text.split(/\r?\n/).map(line=>({runs:[{text:line,fontSize,bold}]})),
 });
 return slides.flatMap(({title,body},slide)=>[
  ...(slide?[{op:'addBlankSlide',target:{slide:slide-1}}]:[]),
  textarea(slide,title,400000,840000,30,true),
  textarea(slide,body,1540000,3000000,17,false),
 ]);
}

async function readPlain(path,isHtml){
 const file=await open(path,'r');
 try{
  const buf=Buffer.alloc(32000);
  const {bytesRead}=await file.read(buf,0,buf.length,0);
  let text=buf.subarray(0,bytesRead).toString('utf8');
  if(isHtml)text=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<[^>]*>/g,' ');
  return {text:text.slice(0,16000),truncated:text.length>16000||bytesRead===buf.length};
 }finally{await file.close();}
}

function bounded(result){
 if(JSON.stringify(result).length<=21000)return result;
 const {detail,...rest}=result;
 return {...rest,detail_preview:JSON.stringify(detail??{}).slice(0,result.text?4500:10000),truncated:true};
}

async function invoke(work,command,positionals,options,data,transport){
 const env={
  ...processEnv(),HOME:work,XDG_CONFIG_HOME:join(work,'config'),XDG_CACHE_HOME:join(work,'cache'),
  GENOFFICE_APP_BIN:'/usr/local/bin/genoffice-render',
  GENOFFICE_ALLOWED_ROOTS:work,GENOFFICE_AUTH_DIR:join(work,'auth'),GENOFFICE_USER_DATA:join(work,'user-data'),
  GENOFFICE_AUDIT_LOG:'off',TMPDIR:work,
 };
 let raw;
 try{
  const flags=Object.fromEntries(Object.entries(options).filter(([,value])=>value!==undefined&&value!==false)
   .map(([key,value])=>[key,value===true?true:String(value)]));
  const input=JSON.stringify({command,positionals,flags,data});
  raw=transport?await transport.run(work,input):await run(process.execPath,['/opt/worker/genoffice-runner.cjs'],{cwd:work,env,input,timeout:210000});
 }catch(error){
  if(error.code==='PROCESS_TIMEOUT')throw error;
  throw fault('GENOFFICE_FAILED','GenOffice did not complete the request. Check the input format and worker status.');
 }
 let result;
 try{result=JSON.parse(raw);}catch{throw fault('GENOFFICE_RESPONSE','GenOffice returned an invalid or oversized response. Request a smaller range.');}
 if(result.status!=='ok'){
  const detail=result.detail?JSON.stringify(result.detail).slice(0,1400):undefined;
  const guidance=[result.message,result.suggestion,detail].filter(Boolean).join(' ');
  throw fault('GENOFFICE_'+String(result.error??'FAILED').toUpperCase(),guidance.slice(0,2500)||'GenOffice could not complete the request');
 }
 return {summary:String(result.summary??'GenOffice completed the request').slice(0,16000),detail:result.detail,warnings:result.warnings};
}

async function stageFile(work,entry,budget,resolvePath){
 if(!entry)return undefined;
 const source=await resolvePath(entry.path);
 const info=await lstat(source);
 if(!info.isFile()||info.size>100*1024*1024)throw fault('OFFICE_INPUT','GenOffice inputs must be regular files up to 100 MiB');
 budget.remaining-=info.size;
 if(budget.remaining<0)throw fault('OFFICE_INPUT','The combined GenOffice inputs exceed 200 MiB');
 const name=safeName(entry.name,basename(source));
 let destination=join(work,name);
 try{await copyFile(source,destination,constants.COPYFILE_EXCL);}
 catch(error){
  if(error.code!=='EEXIST')throw error;
  destination=join(work,randomUUID()+'-'+name);
  await copyFile(source,destination,constants.COPYFILE_EXCL);
 }
 return destination;
}

function resolveAssets(value,assets){
 if(Array.isArray(value))return value.map(item=>resolveAssets(item,assets));
 if(!value||typeof value!=='object')return value;
 if(Object.keys(value).length===1&&typeof value.file_id==='string'){
  const target=assets.get(value.file_id);
  if(!target)throw fault('OFFICE_ASSET','Include every referenced asset ID in asset_file_ids');
  return target;
 }
 return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,resolveAssets(item,assets)]));
}

async function exportFiles(files,workspace,resolvePath){
 if(!files.length)return [];
 const directory=await resolvePath('outputs');
 await mkdir(directory,{recursive:true});
 const folder=await resolvePath('outputs/'+randomUUID());
 await mkdir(folder);
 try{
  const outputs=[];
  for(const source of files){
   const info=await lstat(source);
   if(!info.isFile()||info.size===0)throw fault('OFFICE_OUTPUT','GenOffice did not write a usable output file');
   const destination=join(folder,basename(source));
   await copyFile(source,destination,constants.COPYFILE_EXCL);
   outputs.push({path:relative(workspace,destination),mediaType:mime[extension(destination)]??'application/octet-stream'});
  }
  return outputs;
 }catch(error){
  await rm(folder,{recursive:true,force:true});
  throw error;
 }
}

export async function office(operation,args,transport){
 const workspace=transport?.workspace??root;
 const resolvePath=transport?.resolvePath??scoped;
 const work=await mkdtemp(join(transport?.temp??tmpdir(),'genoffice-'));
 let preserveWork=false;
 try{
  const budget={remaining:200*1024*1024};
  const source=await stageFile(work,args.source,budget,resolvePath);
  const other=await stageFile(work,args.other,budget,resolvePath);
  const assets=new Map();
  for(const asset of args.assets??[]){
   if(!assets.has(asset.id))assets.set(asset.id,await stageFile(work,asset,budget,resolvePath));
  }
  const scratch=await mkdtemp(join(work,'job-'));
  const write=async(name,value)=>{
   const path=join(scratch,name);
   await writeFile(path,typeof value==='string'?value:JSON.stringify(resolveAssets(value,assets)),{flag:'wx'});
   return path;
  };
  const deliver=join(scratch,'deliver');
  await mkdir(deliver);
  let result,output;
  const call=(command,positionals=[],options={},data)=>invoke(work,command,positionals,options,data,transport);
  const format=extension(source??'');
  const save=(ext,fallback)=>{
   const name=safeName(args.output_name,fallback);
   output=join(deliver,name.toLowerCase().endsWith('.'+ext)?name:name+'.'+ext);
   return {out:output};
  };
  const revised=ext=>save(ext,basename(source,extname(source))+'-edited');
  const apply=async(domain,kind,payload)=>call(domain,['apply',source],{
   [kind]:await write('edits.json',payload),'dry-run':args.dry_run,
   ...(!args.dry_run?revised(format):{}),
   ...(domain==='docs'?{track:args.track,author:args.author}:{}),
  });
  const stageContext=async()=>{
   if(args.style)await write('style.md',args.style);
   return args.outline?{outline:await write('outline.json',args.outline)}:{};
  };

  switch(operation){
   case 'document_formats':
    return call('formats');
   case 'document_info':
    return bounded(await call('info',[source]));
   case 'document_create': {
    const stageExt=args.source_format==='markdown'?'md':'html';
    // Keep generated input beside staged assets so relative references resolve.
    const input=source??join(work,randomUUID()+'.'+stageExt);
    if(!source)await writeFile(input,args.source_text??legacyHtml(args),{flag:'wx'});
    result=await call('create',[],{type:args.format,from:input,...save(args.format,'document')});
    break;
   }
   case 'document_extract': {
    if(['txt','md','markdown','html','htm','csv','tsv','log','json','xml','rtf','yaml','yml'].includes(format))return readPlain(source,['html','htm'].includes(format));
    if(format==='docx')result=await call('docs',['read',source],{'max-chars':2000});
    else if(['xlsx','xlsm'].includes(format))result=await call('sheet',['read',source],{'max-rows':40,range:'A1:Z40'});
    else if(format==='pptx')result=await call('slides',['read',source],{'max-chars':1000});
    else if(format==='pdf')result=await call('pdf',['read',source],{'max-chars':1000});
    else throw fault('OFFICE_FORMAT','Convert this file into DOCX, XLSX, PPTX, or PDF before extracting content');
    const detail=result.detail??{};
    const texts=[];
    const collect=value=>{
     if(!value||typeof value!=='object')return;
     if(Array.isArray(value)){value.forEach(collect);return;}
     for(const [key,item] of Object.entries(value)){
      if(typeof item==='string'&&['text','preview','value','formula'].includes(key))texts.push(item);
      else if(key==='rows'&&Array.isArray(item)&&item.every(Array.isArray)){
       for(const row of item) texts.push(row.map(cell=>typeof cell==='object'&&cell!==null?JSON.stringify(cell):String(cell??'')).join('\t'));
      }else collect(item);
     }
    };
    collect(detail.items??detail.pages_read??detail.pages??detail);
    const text=texts.join('\n');
    return bounded({...result,text:text.slice(0,12000),truncated:text.length>12000||Boolean(detail.truncated)});
   }
   case 'document_read':
    return bounded(await call('docs',['read',source],{
     range:args.range,full:args.full,...Object.fromEntries((args.include??[]).map(name=>[name,true])),
    }));
   case 'document_edit':
    result=await apply('docs','ops',args.ops);break;
   case 'document_check':
    return bounded(await call('docs',['check',source]));
   case 'document_compare':
    result=await call('docs',['compare',source,other],{
     ...save('docx','comparison'),author:args.author,granularity:args.granularity,ignore:args.ignore?.join(','),
    });
    break;
   case 'document_convert':
    result=await call('convert',[source],{
     to:args.to,...save(args.to,basename(source,extname(source))),sheet:args.sheet,password:args.password,
     'neutralize-formulas':args.neutralize_formulas,
    });
    break;
   case 'document_merge':
    result=await call('merge',[source],{
     data:await write('merge-data.json',JSON.stringify(args.data)),...save(format,basename(source,extname(source))+'-merged'),strict:args.strict,
    });
    break;
   case 'document_render': {
    result=await call('render',[source],{out:deliver,page:args.page,scale:args.scale,el:args.element,pad:args.pad});
    const images=(await readdir(deliver)).filter(name=>extension(name)==='png').sort();
    if(!images.length)throw fault('OFFICE_OUTPUT','GenOffice did not render a PNG');
    const bytes=await readFile(join(deliver,images[0]));
    const screenshot={width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),image:bytes.toString('base64')};
    if(args.preview_only)return {summary:'Rendered document preview',screenshot};
    const files=await exportFiles(images.map(name=>join(deliver,name)),workspace,resolvePath);
    return {...bounded(result),screenshot:{...screenshot,path:files[0].path},files:files.slice(1)};
   }
   case 'document_guide': {
    result=await call('guide',args.topic?[args.domain,args.topic]:[args.domain],{index:!args.topic});
    return bounded(args.topic?result:{summary:result.summary});
   }
   case 'pdf_read':
    return bounded(await call('pdf',['read',source],{page:args.page,range:args.range,'max-chars':args.max_chars,password:args.password}));
   case 'pdf_form_fields':
    return bounded(await call('pdf-edit',[source],{},{action:'form_fields'}));
   case 'pdf_edit':
    revised('pdf');
    result=await call('pdf-edit',[source,output],{},{...args,action:'edit'});break;
   case 'pdf_pages': {
    const {change}=args;
    if([source,other,...assets.values()].filter(Boolean).some(path=>extension(path)!=='pdf')){
     throw fault('OFFICE_FORMAT','PDF page operations require PDF inputs');
    }
    if(change.action==='split_files'){
     result=await call('pdf-edit',[source,deliver],{},change);
     const parts=(await readdir(deliver)).filter(name=>extension(name)==='pdf').sort();
     return {...result,files:await exportFiles(parts.map(name=>join(deliver,name)),workspace,resolvePath)};
    }
    revised('pdf');
    result=await call('pdf-edit',[source,output],{},{...change,other,others:(args.assets??[]).map(asset=>assets.get(asset.id))});
    break;
   }
   case 'spreadsheet_create': {
    const input=source??await write('workbook.json',{sheets:args.sheets});
    result=await call('create',[],{type:'xlsx',from:input,...save('xlsx','workbook'),header:args.header,decimal:args.decimal});
    break;
   }
   case 'spreadsheet_inspect':
    return bounded(await call('sheet',['read',source],{
     sheet:args.sheet,range:args.range,cols:args.cols,'max-rows':args.max_rows,formats:args.formats,stats:args.stats,where:args.where,
    }));
   case 'spreadsheet_edit':
    if(args.cells&&args.dry_run)throw fault('OFFICE_ARGUMENTS','Use workbook ops to validate without saving');
    result=await apply('sheet',args.cells?'cells':'ops',args.cells??args.ops);break;
   case 'spreadsheet_check':
    return bounded(await call('sheet',['check',source]));
   case 'spreadsheet_links':
    result=await call('sheet',['links',source],args.break_links?{
     ...revised(format),break:args.break_links.join(','),
    }:{});break;
   case 'slides_create': {
    let creation;
    if(args.pages){
     const context=await stageContext();
     const directory=join(scratch,'pages');
     await mkdir(directory);
     for(const [index,spec] of args.pages.entries())await write('pages/'+String(index+1).padStart(2,'0')+'.json',spec);
     creation={spec:directory,...context};
    }else if(args.spec)creation={spec:await write('deck.json',args.spec)};
    else creation={ops:await write('slide-ops.json',args.ops??titleSlides(args.slides))};
    result=await call('create',[],{type:'pptx',...creation,...save('pptx','slides')});
    break;
   }
   case 'slides_read':
    return bounded(await call('slides',['read',source],{slide:args.slide,full:args.full,layouts:args.layouts,units:args.units}));
   case 'slides_edit':
    result=await apply('slides','ops',args.ops);break;
   case 'slides_delete':
    result=await apply('slides','ops',[{op:'deleteSlide',target:{slide:args.slide}}]);break;
   case 'slides_replace':
    result=await call('slides',['replace',source],{...revised('pptx'),slide:args.slide,
     spec:await write('page.json',args.spec),...await stageContext(),
    });break;
   case 'slides_check':
    return bounded(await call('slides',['check',await write('spec.json',args.spec)],{...await stageContext(),page:args.page}));
   case 'slides_audit':
    return bounded(await call('slides',['audit',source],{slide:args.slide}));
   default:
    throw fault('UNKNOWN_OPERATION','Unknown GenOffice operation');
  }
  return bounded({...result,files:output?await exportFiles([output],workspace,resolvePath):[]});
 }catch(error){
  preserveWork=error?.code==='GENOFFICE_STOP_UNCONFIRMED';
  throw error;
 }finally{
  if(!preserveWork)await rm(work,{recursive:true,force:true,maxRetries:5,retryDelay:120});
 }
}
