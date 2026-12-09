import {visibleMessages} from './Messages';

function safeTitle(conversation:any){
 return String(conversation?.title||'conversation').replace(/[\\/:*?"<>|]+/g,'_').trim()||'conversation';
}

function escapeHtml(text:string){
 return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escapeCsv(value:string){
 return `"${String(value??'').replace(/"/g,'""')}"`;
}

export function conversationToPlainText(conversation:any){
 const messages=visibleMessages(conversation);
 return messages.map((m:any)=>`${m.role==='user'?'User':'Assistant'}:\n${String(m.content??'')}`).join('\n\n---\n\n');
}

export function conversationToMarkdown(conversation:any){
 const messages=visibleMessages(conversation);
 return `# ${conversation?.title||'Conversation'}\n\n`+messages.map((m:any)=>`## ${m.role}\n\n${String(m.content??'')}`).join('\n\n');
}

export function conversationToJson(conversation:any){
 const messages=visibleMessages(conversation).map((m:any)=>({id:m.id,role:m.role,content:m.content,createdAt:m.createdAt}));
 return JSON.stringify({id:conversation.id,title:conversation.title,projectId:conversation.projectId??null,createdAt:conversation.createdAt,messages},null,2);
}

export function conversationToCsv(conversation:any){
 const rows=visibleMessages(conversation).map((m:any)=>[escapeCsv(m.role),escapeCsv(m.createdAt??''),escapeCsv(m.content??'')].join(','));
 return ['role,createdAt,content',...rows].join('\r\n');
}

export function conversationToHtml(conversation:any){
 const messages=visibleMessages(conversation);
 const body=messages.map((m:any)=>`<section class="msg ${escapeHtml(String(m.role))}"><h3>${escapeHtml(m.role==='user'?'User':'Assistant')}</h3><pre>${escapeHtml(String(m.content??''))}</pre></section>`).join('\n');
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(String(conversation?.title||'Conversation'))}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.6;color:#1e1e1e}h1{font-size:22px;margin-bottom:24px}.msg{padding:14px 16px;border:1px solid #e3e2dc;border-radius:10px;margin-bottom:14px}.msg.user{background:#f7f6f1}h3{margin:0 0 8px;font-size:13px;text-transform:uppercase;color:#666}pre{margin:0;white-space:pre-wrap;font-family:inherit}</style>
</head><body><h1>${escapeHtml(String(conversation?.title||'Conversation'))}</h1>${body}</body></html>`;
}

function pdfAscii(text:string){
 return text.replace(/[^\x20-\x7E]/g,'?').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
}

function wrapLines(text:string,width=88){
 const out:string[]=[];
 for(const rawLine of text.split(/\r?\n/)){
  if(!rawLine){out.push('');continue;}
  let rest=rawLine;
  while(rest.length>width){
   let cut=rest.lastIndexOf(' ',width);
   if(cut<20)cut=width;
   out.push(rest.slice(0,cut));
   rest=rest.slice(cut).trimStart();
  }
  out.push(rest);
 }
 return out;
}

export function conversationToPdfBytes(conversation:any):Uint8Array{
 const lines=wrapLines(`${conversation?.title||'Conversation'}\n\n`+conversationToPlainText(conversation),88);
 const perPage=48;
 const pages:string[][]=[];
 for(let i=0;i<lines.length;i+=perPage)pages.push(lines.slice(i,i+perPage));
 if(!pages.length)pages.push(['']);

 const objects:string[]=[];
 const addObj=(content:string)=>{objects.push(content);return objects.length;};
 const fontId=addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 const pageIds:number[]=[];
 const pagesIdPlaceholder=addObj(''); // placeholder for /Pages

 for(const pageLines of pages){
  const streamLines=['BT','/F1 10 Tf','48 756 Td','14 TL'];
  for(const line of pageLines){
   streamLines.push(`(${pdfAscii(line)}) Tj T*`);
  }
  streamLines.push('ET');
  const stream=streamLines.join('\n');
  const contentId=addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  const pageId=addObj(`<< /Type /Page /Parent ${pagesIdPlaceholder} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
  pageIds.push(pageId);
 }

 objects[pagesIdPlaceholder-1]=`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(id=>`${id} 0 R`).join(' ')}] >>`;
 const catalogId=addObj(`<< /Type /Catalog /Pages ${pagesIdPlaceholder} 0 R >>`);

 let pdf='%PDF-1.4\n';
 const offsets:number[]=[0];
 for(let i=0;i<objects.length;i++){
  offsets.push(pdf.length);
  pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;
 }
 const xrefPos=pdf.length;
 pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 for(let i=1;i<=objects.length;i++){
  pdf+=`${String(offsets[i]).padStart(10,'0')} 00000 n \n`;
 }
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
 return new TextEncoder().encode(pdf);
}

export function exportConversationFile(conversation:any,format:'json'|'csv'|'md'|'html'|'pdf'){
 const name=safeTitle(conversation);
 let data:BlobPart;
 let type:string;
 let ext:string=format;
 if(format==='json'){data=conversationToJson(conversation);type='application/json';}
 else if(format==='csv'){data=conversationToCsv(conversation);type='text/csv;charset=utf-8';}
 else if(format==='html'){data=conversationToHtml(conversation);type='text/html;charset=utf-8';}
 else if(format==='pdf'){data=conversationToPdfBytes(conversation) as unknown as BlobPart;type='application/pdf';}
 else{data=conversationToMarkdown(conversation);type='text/markdown;charset=utf-8';ext='md';}
 const url=URL.createObjectURL(new Blob([data],{type}));
 const link=document.createElement('a');
 link.href=url;
 link.download=`${name}.${ext}`;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
