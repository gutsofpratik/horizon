import type {LocalFileEntry} from './LocalFileViewer';

export type ChatTab={
 id:string;
 title:string;
 kind:'new'|'url'|'file'|'local-file'|'artifact'|'artifacts';
 url?:string;
 fileId?:string;
 localFile?:LocalFileEntry;
 artifact?:any;
 artifactId?:string;
 draftId?:string;
 history?:string[];
 historyIndex?:number;
 reloadKey?:number;
 useChromium?:boolean;
};

export function matchesArtifactTab(tab:ChatTab,artifact:any):boolean{
 if(tab.kind!=='artifact'||!artifact)return false;
 if(tab.artifactId&&artifact.id&&tab.artifactId===artifact.id)return true;
 if(tab.artifact?.id&&artifact.id&&tab.artifact.id===artifact.id)return true;
 if(tab.draftId&&artifact.draftId&&tab.draftId===artifact.draftId)return true;
 if(!artifact.isDraft&&tab.artifact?.isDraft){
  if(artifact.draftId&&(tab.draftId===artifact.draftId||tab.artifact.id===artifact.draftId))return true;
  if(tab.artifact.artifactId&&tab.artifact.artifactId===artifact.id)return true;
  if(tab.artifact.conversationId&&tab.artifact.conversationId===artifact.conversationId&&tab.artifact.draftStatus==='generating'){
   if(tab.artifact.title===artifact.title||!artifact.draftId)return true;
  }
 }
 return false;
}

export function openArtifactInTabs(tabs:ChatTab[],artifact:any):{tabs:ChatTab[];activeTabId:string}{
 const existing=tabs.find(tab=>matchesArtifactTab(tab,artifact));
 if(existing){
  const updated=tabs.map(tab=>tab.id===existing.id?{
   ...tab,
   title:artifact.title||tab.title,
   artifact,
   artifactId:artifact.isDraft?(artifact.artifactId??tab.artifactId):artifact.id,
   draftId:artifact.isDraft?(artifact.draftId??artifact.id):tab.draftId,
  }:tab);
  return {tabs:updated,activeTabId:existing.id};
 }
 const rawId=String(artifact.id??artifact.draftId??Math.random().toString(36).slice(2,8));
 const id='artifact-'+rawId;
 const nextTab:ChatTab={
  id,
  title:artifact.title||'Artifact',
  kind:'artifact',
  artifact,
  artifactId:artifact.isDraft?artifact.artifactId:artifact.id,
  draftId:artifact.isDraft?(artifact.draftId??artifact.id):artifact.draftId,
 };
 if(tabs.length===1&&tabs[0].id.startsWith('new-')&&tabs[0].kind==='new'){
  return {tabs:[nextTab],activeTabId:id};
 }
 return {tabs:[...tabs,nextTab],activeTabId:id};
}

export function syncArtifactUpdateInTabs(tabs:ChatTab[],artifact:any):ChatTab[]{
 if(!artifact)return tabs;
 let changed=false;
 const next=tabs.map(tab=>{
  if(!matchesArtifactTab(tab,artifact))return tab;
  if(!artifact.isDraft&&tab.artifact&&!tab.artifact.isDraft&&tab.artifact.id===artifact.id&&tab.artifact.version>artifact.version)return tab;
  changed=true;
  return {
   ...tab,
   title:artifact.title||tab.title,
   artifact,
   artifactId:artifact.isDraft?(artifact.artifactId??tab.artifactId):artifact.id,
   draftId:artifact.isDraft?(artifact.draftId??artifact.id):tab.draftId,
  };
 });
 return changed?next:tabs;
}

export function openArtifactsBrowserInTabs(tabs:ChatTab[]):{tabs:ChatTab[];activeTabId:string}{
 const existing=tabs.find(tab=>tab.kind==='artifacts');
 if(existing)return {tabs,activeTabId:existing.id};
 const nextTab:ChatTab={id:'artifacts-browser',title:'Files',kind:'artifacts'};
 if(tabs.length===1&&tabs[0].id.startsWith('new-')&&tabs[0].kind==='new'){
  return {tabs:[nextTab],activeTabId:nextTab.id};
 }
 return {tabs:[...tabs,nextTab],activeTabId:nextTab.id};
}

export function openFileInTabs(tabs:ChatTab[],file:{id:string;name?:string}):{tabs:ChatTab[];activeTabId:string}{
 const existing=tabs.find(tab=>tab.kind==='file'&&tab.fileId===file.id);
 if(existing){
  const updated=file.name&&existing.title!==file.name?tabs.map(tab=>tab.id===existing.id?{...tab,title:file.name!}:tab):tabs;
  return {tabs:updated,activeTabId:existing.id};
 }
 const id='file-'+file.id;
 const nextTab:ChatTab={id,title:file.name?.trim()||'Document',kind:'file',fileId:file.id};
 if(tabs.length===1&&tabs[0].id.startsWith('new-')&&tabs[0].kind==='new'){
  return {tabs:[nextTab],activeTabId:id};
 }
 return {tabs:[...tabs,nextTab],activeTabId:id};
}
