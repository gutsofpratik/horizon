import JSZip from 'jszip';

export type OfficePreviewData=
 |{kind:'document';paragraphs:{text:string;heading?:number}[];tables:string[][][]}
 |{kind:'spreadsheet';sheets:{name:string;rows:string[][]}[]}
 |{kind:'presentation';slides:{index:number;lines:string[]}[];}
 |{kind:'error';message:string};

export function isOfficeFile(name:string){
 return /\.(docx|xlsx|pptx|odt|ods|odp|csv|tsv)$/i.test(name);
}

function parseXml(xml:string){
 return new DOMParser().parseFromString(xml,'application/xml');
}

function parseCsv(text:string,sep:string){
 return text.split(/\r?\n/).filter(line=>line.length>0).slice(0,500).map(line=>line.split(sep).map(c=>c.replace(/^"|"$/g,'')));
}

function colIndex(ref:string){
 const letters=ref.replace(/\d+/g,'').toUpperCase();
 let idx=0;
 for(let i=0;i<letters.length;i++)idx=idx*26+(letters.charCodeAt(i)-64);
 return Math.max(0,idx-1);
}

export async function parseOfficeFile(file:File):Promise<OfficePreviewData>{
 const ext=file.name.split('.').at(-1)?.toLowerCase()??'';
 if(ext==='csv'||ext==='tsv'){
  const rows=parseCsv(await file.text(),ext==='tsv'?'\t':',');
  return {kind:'spreadsheet',sheets:[{name:file.name,rows}]};
 }
 try{
  const zip=await JSZip.loadAsync(await file.arrayBuffer());

  if(ext==='docx'){
   const docXml=await zip.file('word/document.xml')?.async('string');
   if(!docXml)return {kind:'error',message:'Could not read document.xml'};
   const doc=parseXml(docXml);
   const paragraphs:{text:string;heading?:number}[]=[];
   const pNodes=[...doc.getElementsByTagName('w:p')];
   for(const p of pNodes){
    const style=p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val')??'';
    const hm=style.match(/Heading(\d)/i);
    const text=[...p.getElementsByTagName('w:t')].map(n=>n.textContent??'').join('');
    if(text.trim())paragraphs.push({text,heading:hm?Number(hm[1]):undefined});
   }
   const tables:string[][][]=[];
   for(const tbl of [...doc.getElementsByTagName('w:tbl')]){
    const rows=[...tbl.getElementsByTagName('w:tr')].map(tr=>[...tr.getElementsByTagName('w:tc')].map(tc=>[...tc.getElementsByTagName('w:t')].map(t=>t.textContent??'').join(' ')));
    if(rows.length)tables.push(rows);
   }
   return {kind:'document',paragraphs,tables};
  }

  if(ext==='xlsx'){
   const sharedXml=await zip.file('xl/sharedStrings.xml')?.async('string');
   const shared:string[]=[];
   if(sharedXml){
    const sDoc=parseXml(sharedXml);
    for(const si of [...sDoc.getElementsByTagName('si')]){
     shared.push([...si.getElementsByTagName('t')].map(t=>t.textContent??'').join(''));
    }
   }
   const sheetFiles=Object.keys(zip.files).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(k)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   const sheets:{name:string;rows:string[][]}[]=[];
   for(let i=0;i<sheetFiles.length;i++){
    const sXml=await zip.file(sheetFiles[i])?.async('string');
    if(!sXml)continue;
    const sDoc=parseXml(sXml);
    const rows:string[][]=[];
    for(const rowNode of [...sDoc.getElementsByTagName('row')].slice(0,500)){
     const row:string[]=[];
     for(const c of [...rowNode.getElementsByTagName('c')]){
      const r=c.getAttribute('r')??'';
      const t=c.getAttribute('t')??'';
      const v=c.getElementsByTagName('v')[0]?.textContent??c.getElementsByTagName('t')[0]?.textContent??'';
      const val=t==='s'?shared[Number(v)]??v:v;
      const idx=r?colIndex(r):row.length;
      while(row.length<idx)row.push('');
      row[idx]=val;
     }
     if(row.some(Boolean))rows.push(row);
    }
    sheets.push({name:`Sheet ${i+1}`,rows});
   }
   return {kind:'spreadsheet',sheets};
  }

  if(ext==='pptx'){
   const slideFiles=Object.keys(zip.files).filter(k=>/^ppt\/slides\/slide\d+\.xml$/i.test(k)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   const slides:{index:number;lines:string[]}[]=[];
   for(let i=0;i<slideFiles.length;i++){
    const sXml=await zip.file(slideFiles[i])?.async('string');
    if(!sXml)continue;
    const sDoc=parseXml(sXml);
    const lines=[...sDoc.getElementsByTagName('a:p')].map(p=>[...p.getElementsByTagName('a:t')].map(t=>t.textContent??'').join('')).filter(l=>l.trim());
    slides.push({index:i+1,lines});
   }
   return {kind:'presentation',slides};
  }

  if(ext==='odt'||ext==='ods'||ext==='odp'){
   const cXml=await zip.file('content.xml')?.async('string');
   if(!cXml)return {kind:'error',message:'Could not read content.xml'};
   const cDoc=parseXml(cXml);
   const paragraphs=[...cDoc.getElementsByTagName('text:p'),...cDoc.getElementsByTagName('text:h')].map(n=>({text:n.textContent??'',heading:n.tagName==='text:h'?2:undefined})).filter(p=>p.text.trim());
   return {kind:'document',paragraphs,tables:[]};
  }

  return {kind:'error',message:'Unsupported Office format'};
 }catch(err:any){
  return {kind:'error',message:err?.message??'Failed to parse Office file'};
 }
}
