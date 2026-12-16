import {previewLinkScript} from '../browser/navigation';
import {printArtifact,renderDiagramPng,safeDiagram,saveArtifactBlob} from './render-export';
import {ArtifactActions} from './ArtifactActions';
import {ResizeHandle} from './ResizeHandle';
import {useState,useEffect,useRef} from 'react';
import {X,Code2,Eye,Download,Files,Copy,Check,Maximize2,Minimize2,RotateCcw,Loader2,Printer} from 'lucide-react';
import {Markdown} from '../components/Markdown';import {downloadText} from '../app/api';
function Diagram({source}:{source:string}){const [html,setHtml]=useState('');const [error,setError]=useState('');useEffect(()=>{let active=true;setError('');import('mermaid').then(async({default:mermaid})=>{mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral',htmlLabels:false});const result=await mermaid.render('diagram-'+crypto.randomUUID(),source);if(active)setHtml(result.svg);}).catch(error=>{if(active)setError(error.message);});return()=>{active=false;};},[source]);return error?<p className="preview-error">Diagram could not render: {error}</p>:html?<div className="diagram-preview" dangerouslySetInnerHTML={{__html:html}}/>:<div className="preview-loading"><Loader2 className="spin" size={20}/>Rendering diagram…</div>;}
export function ArtifactPanel({artifact,onClose,embedded=false,onOpenFiles}:{artifact:any;onClose:()=>void;embedded?:boolean;onOpenFiles?:()=>void}){
 const [tab,setTab]=useState('preview');const [selectedVersion,setVersion]=useState<number>();const version=selectedVersion??artifact.version;const [copied,setCopied]=useState(false);const [wide,setWide]=useState(false);const [width,setWidth]=useState<number>();const [reload,setReload]=useState(0);const [loading,setLoading]=useState(true);
 const content=useRef<HTMLDivElement>(null);
 const [exportError,setExportError]=useState('');
 const [exporting,setExporting]=useState(false);
 const onCloseRef=useRef(onClose);onCloseRef.current=onClose;
 useEffect(()=>{setVersion(undefined);setTab(artifact.isDraft?'source':'preview');},[artifact.id,artifact.isDraft]);
 useEffect(()=>{setLoading(true);setExportError('');},[artifact.id,version]);
 useEffect(()=>{if(embedded)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')onCloseRef.current();};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[embedded]);
 const source=artifact.versions?.find((item:any)=>item.number===version)?.source??artifact.source;const previewable=['html','svg','markdown','mermaid'].includes(artifact.type);const html='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">'+previewLinkScript+source;
 const exportVisible=async(format:'svg'|'png'|'pdf')=>{
  if(exporting)return;
  setExportError('');setExporting(true);
  try{
   const filename=(artifact.title.replace(/[^a-z0-9_-]/gi,'_')||'artifact')+'-v'+version;
   if(format==='pdf'){
    const current=content.current?.querySelector<HTMLElement>('.markdown');
    if(!current)throw new Error('Open the document preview before printing.');
    await printArtifact(current,filename);
   }else{
    const diagram=artifact.type==='mermaid'?content.current?.querySelector('.diagram-preview svg')?.outerHTML:source;
    if(!diagram)throw new Error('Wait for the diagram preview to finish rendering.');
    const svg=safeDiagram(diagram);
    const blob=format==='svg'?new Blob([svg],{type:'image/svg+xml'}):await renderDiagramPng(svg);
    saveArtifactBlob(blob,filename+'.'+format);
   }
  }catch(error){setExportError((error as Error).message);}
  finally{setExporting(false);}
 };
 const versionLabel=artifact.isDraft?(artifact.draftStatus==='generating'?'Drafting…':'Draft incomplete'):'version '+version;
 const toolbar=<div className="artifact-toolbar">
  <div className="segmented">{previewable&&<button disabled={artifact.isDraft} className={tab==='preview'?'selected':''} onClick={()=>setTab('preview')}><Eye size={14}/>Preview</button>}<button className={tab==='source'||!previewable?'selected':''} onClick={()=>setTab('source')}><Code2 size={14}/>Code</button></div>
  <span className="artifact-meta">{artifact.language??artifact.type} · {versionLabel}</span>
  <select disabled={artifact.isDraft} aria-label="Artifact version" value={version} onChange={event=>{const next=Number(event.target.value);setVersion(next===artifact.version?undefined:next);}}>{(artifact.versions??[{number:artifact.version}]).map((item:any)=><option key={item.number} value={item.number}>v{item.number}{item.number===artifact.version?' (latest)':''}</option>)}</select>
  {['html','svg'].includes(artifact.type)&&!artifact.isDraft&&<button className="icon-button" aria-label="Reload preview" title="Reload preview" onClick={()=>{setReload(reload+1);setLoading(true);}}><RotateCcw size={15}/></button>}
  <button className="icon-button" aria-label="Copy artifact source" title={copied?'Copied':'Copy source'} onClick={async()=>{await navigator.clipboard.writeText(source);setCopied(true);setTimeout(()=>setCopied(false),1500);}}>{copied?<Check size={15}/>:<Copy size={15}/>}</button>
  <button className="icon-button" aria-label="Download artifact" title="Download artifact" onClick={()=>downloadText(artifact.title.replace(/[^a-z0-9_-]/gi,'_')+'.'+(artifact.type==='code'?({swift:'swift',swiftui:'swift',typescript:'ts',javascript:'js',python:'py',tsx:'tsx',jsx:'jsx'} as any)[String(artifact.language??'').toLowerCase()]??'txt':({html:'html',svg:'svg',markdown:'md',code:'txt',mermaid:'mmd',document:'txt'} as any)[artifact.type]),source)}><Download size={16}/></button>
  {!artifact.isDraft&&tab==='preview'&&['svg','mermaid'].includes(artifact.type)&&<div className="button-group" aria-label="Export rendered diagram"><button type="button" className="secondary-button compact" disabled={exporting} onClick={()=>void exportVisible('svg')}>SVG</button><button type="button" className="secondary-button compact" disabled={exporting} onClick={()=>void exportVisible('png')}>PNG</button></div>}
  {!artifact.isDraft&&tab==='preview'&&artifact.type==='markdown'&&<button type="button" className="icon-button" disabled={exporting} title="Print or save as PDF" aria-label="Print or save as PDF" onClick={()=>void exportVisible('pdf')}><Printer size={15}/></button>}
  <ArtifactActions artifact={artifact} version={version}/>
  {onOpenFiles&&<button className="icon-button" aria-label="View artifact files" title="Artifact files" onClick={onOpenFiles}><Files size={15}/></button>}
 </div>;
 const body=<div className="artifact-content" ref={content} key={tab}>{exportError&&<p className="message-error" role="alert">{exportError}</p>}{artifact.isDraft||tab==='source'||!previewable?<div className="artifact-source"><div className="source-heading"><Code2 size={13}/>{artifact.language??artifact.type}<span>{source?source.split('\n').length:0} lines</span></div>{artifact.isDraft&&!source?<div className="draft-source-wait" role="status"><span className="thinking-shimmer">Generating code…</span><p>Source appears here as the model writes the draft.</p></div>:<pre><code>{source}</code></pre>}</div>:['html','svg'].includes(artifact.type)?<>{loading&&<div className="preview-loading"><Loader2 size={20} className="spin"/>Opening preview…</div>}<iframe data-app-preview key={artifact.id+'-'+version+'-'+reload} title={artifact.title} sandbox="allow-scripts" srcDoc={html} onLoad={()=>setLoading(false)}/></>:artifact.type==='mermaid'?<Diagram key={artifact.id+'-'+version} source={source}/>:<Markdown text={source}/>}</div>;
 const footnote=!embedded||artifact.isDraft?<div className="panel-footnote"><span>{artifact.isDraft?'Draft source · preview opens after completion':['html','svg'].includes(artifact.type)?'':'Saved locally in your workspace'}</span>{!embedded&&['html','svg'].includes(artifact.type)&&<button aria-label="Reload preview" onClick={()=>{setReload(reload+1);setLoading(true);}}><RotateCcw size={13}/></button>}</div>:null;
 if(embedded)return <div className="artifact-panel embedded" aria-label="Artifact preview">{toolbar}{body}{footnote}</div>;
 return <aside style={{width:wide?undefined:width}} className={`artifact-panel ${wide?'panel-wide':''}`} aria-label="Artifact preview"><ResizeHandle width={width} onResize={(value:number)=>{setWidth(value);setWide(false);}}/><div className="panel-heading"><div><strong>{artifact.title}</strong><small>{artifact.language??artifact.type} · {versionLabel}</small></div><div className="button-group"><button className="icon-button" aria-label={wide?'Narrow preview':'Expand preview'} onClick={()=>setWide(!wide)}>{wide?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button><button className="icon-button" aria-label="Close artifact" onClick={onClose}><X size={18}/></button></div></div>{toolbar}{body}{footnote}</aside>;
}
