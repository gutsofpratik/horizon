import {z} from 'zod';
import {relative} from 'node:path';
import {fileInContext,safePath,workspaceRoot} from '../tools/files.ts';
import {ToolRegistry,ToolError,type ToolContext} from '../tools/registry.ts';
import type {AppContext} from '../app.ts';
import {WindowsGenOffice} from './windows-genoffice.ts';

const fileId=z.string().min(1).max(100);
const file=z.object({file_id:fileId});
const outputName=z.string().trim().min(1).max(180);
const range=z.string().min(1).max(60);
const ops=z.array(z.object({op:z.string().min(1).max(100)}).catchall(z.json())).min(1).max(500);
const assets=z.array(fileId).max(30).optional();
const output={output_name:outputName.optional()};
const page=z.number().int().min(1).max(10000);
const slide=z.number().int().min(0).max(9999);
const password=z.string().max(300).optional();
const edits={ops,asset_file_ids:assets,dry_run:z.boolean().optional(),...output};
const json=z.record(z.string(),z.json());
const columns=z.string().max(100).optional();

async function workspaceInputPath(ctx:ToolContext,id:string){
 const stored=fileInContext(ctx,id);
 const root=workspaceRoot(ctx);
 const path=relative(root,stored.absolutePath);
 await safePath(root,path);
 return path.replaceAll('\\','/');
}

async function inputFile(ctx:ToolContext,id:string){
 const stored=fileInContext(ctx,id);
 return {path:await workspaceInputPath(ctx,id),name:stored.name};
}

export function registerGenOfficeTools(registry:ToolRegistry,app:AppContext){
 const windows=app.runtime?.localWorkerEnabled===false?new WindowsGenOffice(app):undefined;
 if(windows)app.ephemeral.set('windowsGenOffice',windows);
 const available=()=>windows?windows.availability():app.runtime?.officeReady?null:app.runtime?.officeError??'GenOffice requires the updated Linux x64 worker';
 function add(name:string,description:string,input:z.ZodType){
  registry.register({
   name:name.replace('_','_genoffice_'),description,input,capability:'document-job',requires:windows?'Native GenOffice pack for Windows':'GenOffice in Docker (Linux x64)',available,
   handler:async(args,ctx)=>{
    if(ctx.executionEnvironmentId)throw new ToolError('GENOFFICE_ENVIRONMENT','GenOffice uses a local runtime. Run this operation in the local workspace.');
    const {file_id,other_file_id,asset_file_ids,...fields}=args;
    const source=file_id?await inputFile(ctx,file_id):undefined;
    const other=other_file_id?await inputFile(ctx,other_file_id):undefined;
    const files=await Promise.all((asset_file_ids??[]).map(async(id:string)=>({id,...await inputFile(ctx,id)})));
    const request={...fields,source,other,assets:files};
    return windows?windows.request(name,request,ctx):app.runtime!.request('genoffice_'+name,request,ctx);
   },
  });
 }
 add('document_create','Create DOCX or PDF with GenOffice from Markdown, restricted HTML, or title and blocks. A PDF can also be created from a registered source file.',z.union([
  z.object({format:z.enum(['pdf','docx']),title:z.string().max(300),blocks:z.array(z.object({type:z.enum(['heading','paragraph','table']),text:z.string().max(50000).optional(),rows:z.array(z.array(z.string())).optional()}).strict()).max(500),output_name:outputName}).strict(),
  z.object({format:z.enum(['pdf','docx']),source_format:z.enum(['markdown','html']),source_text:z.string().min(1).max(500000),output_name:outputName,asset_file_ids:assets}).strict(),
  file.extend({format:z.literal('pdf'),output_name:outputName,asset_file_ids:assets}).strict(),
 ]));
 add('document_formats','List the file conversion routes supported by the installed GenOffice release.',z.object({}).strict());
 add('document_info','Identify a registered file and get format and document metadata from GenOffice.',file.strict());
 add('document_extract','Extract text from a registered DOCX, XLSX, XLSM, PPTX, PDF, Markdown, HTML, CSV or plain-text file. For a wider range or structured data, use the specific read tool. Convert legacy formats first.',file.strict());
 add('document_read','Read Word blocks and optional comments, revisions, headers, properties, notes, styles, fields, sections, or restricted HTML. Range uses zero-based block indexes.',file.extend({
  range:range.optional(),full:z.boolean().optional(),
  include:z.array(z.enum(['html','comments','revisions','header-footer','properties','notes','styles','sections','fields'])).max(9).optional(),
 }).strict());
 add('document_edit','Apply GenOffice Word operations to a new DOCX copy. Use document_guide for op schemas such as findReplace, tracked changes, tables, images, charts, comments, and sections. Reference uploaded assets with a file_id object in file fields.',file.extend({...edits,track:z.boolean().optional(),author:z.string().max(100).optional()}).strict());
 add('document_check','Check a DOCX for broken fields and references, missing assets, headings, and review issues.',file.strict());
 add('document_compare','Compare two DOCX files and save a redline with tracked changes.',file.extend({
  other_file_id:fileId,...output,author:z.string().max(100).optional(),granularity:z.enum(['word','char']).optional(),
  ignore:z.array(z.enum(['formatting','case','whitespace'])).max(3).optional(),
 }).strict());
 add('document_convert','Use GenOffice to convert Office, PDF, Markdown, HTML, CSV, ODF, Hancom, and legacy Office files along supported format routes.',file.extend({
  to:z.enum(['docx','xlsx','pptx','pdf','md','html','csv']),...output,sheet:z.string().max(100).optional(),password,
  neutralize_formulas:z.boolean().optional(),asset_file_ids:assets,
 }).strict());
 add('document_merge','Fill template placeholders in a DOCX, XLSX, or PPTX from JSON data and save an output copy.',file.extend({data:json,strict:z.boolean().optional(),...output}).strict());
 add('document_render','Render one page of a supported GenOffice document into a downloadable PNG. Page numbers are one-based. Use element to crop a PowerPoint element.',file.extend({
  page:page.default(1),scale:z.number().min(0.5).max(3).optional(),element:z.string().max(100).optional(),pad:z.number().int().min(0).max(200).optional(),asset_file_ids:assets,preview_only:z.boolean().optional(),
 }).strict());
 add('document_guide','Get the GenOffice operation catalog index or an exact operation or group schema for Word, spreadsheets, and slides. Slide topics design and spec give the deck format.',z.object({
  domain:z.enum(['docs','sheets','slides']),topic:z.string().regex(/^[\w-]+$/).max(100).optional(),
 }).strict());
 add('pdf_read','Read PDF text and page metadata with GenOffice. Page numbers are one-based. Scanned pages may have no text layer.',file.extend({
  page:page.optional(),range:range.optional(),max_chars:z.number().int().min(1).max(10000).optional(),password,
 }).strict());

 const pdfIndexes=z.array(slide).min(1).max(500);
 const pdfSize=z.number().min(1).max(14400);
 const fraction=z.number().min(0).max(1);
 const pdfCoordinate=z.number().min(-14400).max(14400);
 const rgb=z.tuple([fraction,fraction,fraction]);
 const quad=z.tuple([pdfCoordinate,pdfCoordinate,pdfCoordinate,pdfCoordinate,pdfCoordinate,pdfCoordinate,pdfCoordinate,pdfCoordinate]);
 add('pdf_form_fields','List the names and types of fields in an existing PDF form before filling it.',file.strict());
 add('pdf_edit','Edit a PDF copy using GenOffice. Fill form fields, set metadata, rotate, delete or reorder pages, append blank pages, or add text markup. Page indexes are zero-based.',file.extend({
  ...output,metadata:z.object({
   title:z.string().max(500).optional(),author:z.string().max(200).optional(),subject:z.string().max(500).optional(),
   keywords:z.string().max(1000).optional(),
  }).strict().optional(),
  delete_pages:pdfIndexes.optional(),page_order:pdfIndexes.optional(),
  rotations:z.array(z.object({pageIndex:slide,delta:z.union([z.literal(90),z.literal(180),z.literal(270),z.literal(-90)])}).strict()).max(500).optional(),
  blank_pages:z.array(z.object({width:pdfSize,height:pdfSize}).strict()).max(30).optional(),
  form_values:z.array(z.discriminatedUnion('kind',[
   z.object({name:z.string().min(1).max(300),kind:z.literal('checkbox'),checked:z.boolean()}).strict(),
   z.object({name:z.string().min(1).max(300),kind:z.enum(['text','radio','choice']),value:z.string().max(5000)}).strict(),
  ])).max(200).optional(),
  markups:z.array(z.object({pageIndex:slide,type:z.enum(['highlight','underline','strikeout','squiggly']),color:rgb,
   quads:z.array(quad).min(1).max(100),
  }).strict()).max(100).optional(),
 }).strict());
 add('pdf_pages','Use GenOffice to extract, merge, split, insert, replace, crop or resize pages in a new PDF. Page indexes are zero-based. Crop sets the visible area and does not redact contents.',file.extend({
  ...output,other_file_id:fileId.optional(),asset_file_ids:assets,
  change:z.discriminatedUnion('action',[
   z.object({action:z.literal('extract'),pages:pdfIndexes}).strict(),
   z.object({action:z.literal('insert'),after_page:z.number().int().min(-1).max(9999)}).strict(),
   z.object({action:z.literal('replace'),pages:pdfIndexes}).strict(),
   z.object({action:z.literal('merge')}).strict(),
   z.object({action:z.literal('crop'),pages:pdfIndexes,rect:z.object({l:fraction,t:fraction,r:fraction,b:fraction}).strict()}).strict(),
   z.object({action:z.literal('resize'),width:pdfSize,height:pdfSize}).strict(),
   z.object({action:z.literal('split_pages'),parts:z.union([z.literal(2),z.literal(4),z.literal(9)])}).strict(),
   z.object({action:z.literal('split_files'),chunk_size:z.number().int().min(1).max(500)}).strict(),
  ]),
 }).strict().superRefine((args,ctx)=>{
  if(['insert','replace'].includes(args.change.action)&&!args.other_file_id)
   ctx.addIssue({code:'custom',path:['other_file_id'],message:'Provide the PDF to insert or use as a replacement'});
  if(args.change.action==='merge'&&!args.asset_file_ids?.length)
   ctx.addIssue({code:'custom',path:['asset_file_ids'],message:'Provide the PDF files to append in the requested order'});
 }));
 add('spreadsheet_create','Create an editable XLSX with GenOffice from numbered, text, and formula cells or an uploaded CSV.',z.union([
  z.object({output_name:outputName,sheets:z.array(z.object({name:z.string().min(1).max(31),rows:z.array(z.array(z.union([z.string(),z.number(),z.boolean(),z.null()]))) }).strict()).min(1).max(20)}).strict(),
  file.extend({output_name:outputName,header:z.boolean().optional(),decimal:z.enum(['.',',']).optional()}).strict(),
 ]));
 add('spreadsheet_inspect','Read workbook values, formulas, and optional formatting from an XLSX or XLSM using GenOffice. Request a focused A1 range for large sheets.',file.extend({
  sheet:z.string().max(100).optional(),range:range.optional(),cols:columns,max_rows:z.number().int().min(1).max(200).default(50),
  formats:z.boolean().optional(),stats:z.boolean().optional(),where:z.string().max(200).optional(),
 }).strict());
 add('spreadsheet_edit','Create a revised workbook copy using GenOffice cell edits or workbook ops. The guide includes formulas, charts, tables, filters, pivot tables, and worksheet changes.',file.extend({...edits,
  ops:ops.optional(),cells:z.array(z.object({cell:z.string().min(1).max(30)}).catchall(z.json())).min(1).max(500).optional(),
 }).strict().refine(args=>Boolean(args.ops)!==Boolean(args.cells),'Provide either ops or cells'));
 add('spreadsheet_check','Check a workbook for formula, range, chart, and layout issues using GenOffice.',file.strict());
 add('spreadsheet_links','List external workbook links, or break selected numbered links into cached values in a new workbook copy.',file.extend({
  break_links:z.array(z.number().int().positive()).min(1).max(100).optional(),...output,
 }).strict());
 add('slides_create','Create an editable PPTX with GenOffice from title/body slides, slide operations, a deck spec, or a staged outline, style and page specs.',z.union([
  z.object({output_name:outputName,slides:z.array(z.object({title:z.string().max(500),body:z.string().max(15000)}).strict()).min(1).max(100)}).strict(),
  z.object({output_name:outputName,ops,asset_file_ids:assets}).strict(),
  z.object({output_name:outputName,spec:json,asset_file_ids:assets}).strict(),
  z.object({output_name:outputName,outline:json,style:z.string().min(1).max(100000),pages:z.array(json).min(1).max(100),asset_file_ids:assets}).strict(),
 ]));
 add('slides_read','Read slide content, tables, notes, element IDs, layouts, and geometry from a PPTX. Slide indexes are zero-based.',file.extend({
  slide:slide.optional(),full:z.boolean().optional(),layouts:z.boolean().optional(),units:z.enum(['emu','in','cm','pt','px']).optional(),
 }).strict());
 add('slides_edit','Apply any GenOffice slide operations to a new PPTX copy. Use slides_read for targets and document_guide for operations such as setText, layouts, charts, and transitions.',file.extend(edits).strict());
 add('slides_delete','Delete a zero-based slide from a new PPTX copy using GenOffice.',file.extend({slide,...output}).strict());
 add('slides_replace','Replace a zero-based slide in a new PPTX copy using a GenOffice page spec.',file.extend({slide,spec:json,outline:json.optional(),style:z.string().max(100000).optional(),asset_file_ids:assets,...output}).strict());
 add('slides_check','Validate a GenOffice deck outline or page spec, with optional style and outline context.',z.object({
  spec:json,outline:json.optional(),style:z.string().max(100000).optional(),page:slide.optional(),asset_file_ids:assets,
 }).strict());
 add('slides_audit','Audit a PPTX for slide element overflow, overlap, and layout issues with GenOffice.',file.extend({slide:slide.optional()}).strict());
}
