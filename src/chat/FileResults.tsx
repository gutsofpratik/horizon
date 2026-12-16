import {FileText,Download} from 'lucide-react';
import {inlineImageUrl} from './inline-image';
import {requestsImageOutput} from '../../packages/contracts/src/image-results';
export function openGeneratedFile(file:any){window.dispatchEvent(new CustomEvent('horizon:open-file',{detail:file}));}
export function GeneratedFileCard({file}:any){
 const image=inlineImageUrl(file);
 return <div className={'generated-file-card'+(image?' generated-image-card':'')}>
  {image&&<button type="button" className="generated-image-preview" onClick={()=>openGeneratedFile(file)} aria-label={'Open image '+file.name}><img src={image} alt={file.name} loading="lazy" decoding="async"/></button>}
  <button className="generated-file-open" onClick={()=>openGeneratedFile(file)} aria-label={'Preview '+file.name}>
   <FileText size={25}/><span><strong>{file.name}</strong><small>{file.size?Math.ceil(file.size/1024)+' KB · ':''}{file.origin==='download'?'Downloaded file':'Generated file'}</small></span>
  </button>
  <a className="icon-button" href={file.url} download={file.name} aria-label={'Download '+file.name} title="Download original file"><Download size={17}/></a>
 </div>;
}
const downloadTools=new Set(['web_download_resource','web_download_file','browser_download']);
const referenceFileTools=new Set([
 'web_fetch',
 'files_list','file_list','directory_list','files_read','file_read','files_search','file_search',
 'files_stat','files_info','files_metadata','files_preview','image_read','image_list','image_inspect','image_analyze','image_metadata','image_open',
 'document_read','spreadsheet_read','slides_read','pdf_read',
]);

export function generatedFiles(tools:any[],attachmentIds:ReadonlySet<string>=new Set(),request=''){
 const files=new Map<string,any>();
 for(const tool of tools){
  const result=tool.result;
  const action=result?.data?.called_tool??tool.name??result?.tool;
  if(result?.status!=='succeeded'||referenceFileTools.has(action))continue;
  // Saved chats can predate the sourceFileId recorded for attachment previews.
  if(action==='image_transform'&&attachmentIds.has(tool.arguments?.file_id)&&!requestsImageOutput(request))continue;
  for(const file of Array.isArray(result.files)?result.files:[]){
   if(typeof file?.id!=='string'||['upload','web-source'].includes(file.origin)||attachmentIds.has(file.id)||file.sourceFileId||file.artifactId)continue;
   if(file.url!=='/api/files/'+file.id||!/^[a-zA-Z0-9_-]+$/.test(file.id))continue;
   if(!files.has(file.id))files.set(file.id,downloadTools.has(action)?{...file,origin:'download'}:file);
  }
 }
 return [...files.values()];
}

export function FileResults({tools,attachmentIds,request}:{tools:any[];attachmentIds:ReadonlySet<string>;request:string}){
 return <div className="generated-files">{generatedFiles(tools,attachmentIds,request).map(file=><GeneratedFileCard key={file.id} file={file}/>)}</div>;
}
