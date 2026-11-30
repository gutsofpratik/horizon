import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {PDFCheckBox,PDFDocument,PDFDropdown,PDFOptionList,PDFRadioGroup,PDFTextField,type PDFField} from 'pdf-lib'
import {
 cropPagesBytes,extractPagesBytes,insertPdfBytes,mergePdfBytes,replacePagesBytes,
 savePdfToPath,setPageSizeBytes,splitPagesBytes,splitPdfBytes,
} from '../../../apps/pdf/src/main/save-pdf'
import type {SavePdfRequest} from '../../../apps/pdf/src/shared/ipc'

function assertPages(indexes:number[],count:number){
 if(indexes.some(index=>!Number.isInteger(index)||index<0||index>=count)){
  throw new Error('Use existing zero-based PDF page indexes from 0 to '+(count-1))
 }
}

function formKind(field:PDFField){
 if(field instanceof PDFTextField)return 'text'
 if(field instanceof PDFCheckBox)return 'checkbox'
 if(field instanceof PDFRadioGroup)return 'radio'
 if(field instanceof PDFDropdown||field instanceof PDFOptionList)return 'choice'
 return 'unsupported'
}

export async function editPdf(source:string,out:string,options:any){
 const bytes=await readFile(source)
 const doc=await PDFDocument.load(bytes,{updateMetadata:false})
 const count=doc.getPageCount()
 if(options.action==='form_fields'){
  return {summary:'Read PDF form fields',detail:{fields:doc.getForm().getFields().map(field=>({
   name:field.getName(),type:formKind(field),
  }))}}
 }
 if(options.action==='edit'){
  const {delete_pages=[],rotations=[],markups=[],form_values=[],blank_pages=[],page_order,metadata}=options
  const total=count+blank_pages.length
  assertPages([...delete_pages,...rotations.map((item:any)=>item.pageIndex),...markups.map((item:any)=>item.pageIndex)],total)
  const deleted=new Set<number>(delete_pages)
  if(deleted.size===total)throw new Error('Keep at least one page in the edited PDF')
  if(page_order){
   assertPages(page_order,total)
   if(new Set(page_order).size!==page_order.length||page_order.length!==total-deleted.size||page_order.some((index:number)=>deleted.has(index))){
    throw new Error('Page order must include every kept original index exactly once')
   }
  }
  const formTypes=new Map(doc.getForm().getFields().map(field=>[field.getName(),formKind(field)]))
  for(const form of form_values){
   if(formTypes.get(form.name)!==form.kind)throw new Error('PDF form field not found with the requested type: '+form.name)
  }
  const request:SavePdfRequest={
   path:source,targetPath:out,markups,formValues:form_values,drawings:[],stamps:[],
   metadata,rotations,deletedPages:delete_pages,pageOrder:page_order,
   blankPages:blank_pages.map((size:{width:number;height:number},index:number)=>({...size,pageIndex:count+index})),
  }
  await savePdfToPath(source,out,request)
  return {summary:'Saved edited PDF',detail:{pages:total-deleted.size}}
 }
 const pages=options.pages??[]
 assertPages(pages,count)
 let result:Uint8Array
 switch(options.action){
  case 'extract':
   result=await extractPagesBytes(bytes,pages);break
  case 'insert': {
   if(options.after_page!==-1)assertPages([options.after_page],count)
   result=(await insertPdfBytes(bytes,await readFile(options.other),options.after_page)).merged;break
  }
  case 'replace':
   result=(await replacePagesBytes(bytes,await readFile(options.other),pages)).merged;break
  case 'merge':
   result=(await mergePdfBytes(bytes,await Promise.all(options.others.map((path:string)=>readFile(path))))).merged;break
  case 'crop':
   result=await cropPagesBytes(bytes,pages,options.rect);break
  case 'resize':
   result=await setPageSizeBytes(bytes,options.width,options.height);break
  case 'split_pages':
   result=await splitPagesBytes(bytes,options.parts);break
  case 'split_files': {
   if(Math.ceil(count/options.chunk_size)>50)throw new Error('Choose a chunk size that yields at most 50 files')
   const parts=await splitPdfBytes(bytes,options.chunk_size)
   for(const [index,data] of parts.entries()){
    await writeFile(join(out,'part-'+String(index+1).padStart(2,'0')+'.pdf'),data,{flag:'wx'})
   }
   return {summary:'Split PDF into '+parts.length+' files'}
  }
  default:
   throw new Error('Unknown PDF operation')
 }
 await writeFile(out,result,{flag:'wx'})
 return {summary:'Saved PDF',detail:{pages:(await PDFDocument.load(result,{updateMetadata:false})).getPageCount()}}
}
