import {useState} from 'react';
import {ArrowUpRight,Download} from 'lucide-react';

type Source={url:string;title:string;host:string;download?:{url:string;name:string}};

export function activitySources(tools:any[]):Source[]{
 const sources=new Map<string,Source>();
 for(const tool of tools){
  const result=tool.result;
  if(result?.status!=='succeeded')continue;
  const data=result.data;
  const action=data?.called_tool??tool.name??result.tool;
  const fetched=action==='web_fetch';
  const localFile=fetched&&Array.isArray(result.files)?result.files.find((file:any)=>
   typeof file?.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(file.id)&&file.url==='/api/files/'+file.id):undefined;
  const items=Array.isArray(data?.sources)?data.sources:data?.source?[data.source]:fetched&&data?.url?[data]:[];
  for(const item of items){
   if(typeof item?.url!=='string')continue;
   try{
    const url=new URL(item.url);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||sources.has(url.href))continue;
    const host=url.hostname.replace(/^www\./,'');
    const title=typeof item.title==='string'&&item.title.trim()?item.title:host;
    const name=localFile&&title===host?localFile.name:title;
    sources.set(url.href,{url:url.href,title,host,...(localFile?{download:{url:localFile.url,name}}:{})});
   }catch{}
  }
 }
 return [...sources.values()];
}

export function TimelineSources({sources}:{sources:Source[]}){
 const [expanded,setExpanded]=useState(false);
 const limit=3;
 return <>
  <ul className="life-sources">
   {(expanded?sources:sources.slice(0,limit)).map(source=><li key={source.url}>
    <a href={source.url} target="_blank" rel="noopener noreferrer">
     <span className="life-evidence-text"><strong>{source.title}</strong>{source.host!==source.title&&<small>{source.host}</small>}</span>
     <ArrowUpRight size={14} className="life-evidence-arrow" aria-hidden="true"/>
    </a>
    {source.download&&<a className="life-source-download" href={source.download.url} download={source.download.name}>
     <Download size={14} aria-hidden="true"/>Download source file
    </a>}
   </li>)}
  </ul>
  {sources.length>limit&&<button type="button" className="life-more" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
   {expanded?'Show fewer sources':`Show ${sources.length-limit} more ${sources.length-limit===1?'source':'sources'}`}
  </button>}
 </>;
}
