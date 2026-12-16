export function safeDiagram(source:string){
 const doc=new DOMParser().parseFromString(source,'image/svg+xml');
 const root=doc.documentElement;
 if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror'))throw new Error('The selected revision is not a valid SVG.');
 for(const element of [...root.querySelectorAll('script,foreignObject,iframe,object,embed,link,animate,animateMotion,animateTransform,set')])element.remove();
 for(const element of [root,...root.querySelectorAll('*')])for(const attr of [...element.attributes]){
  const name=attr.localName.toLowerCase();
  const localReferences=attr.value.replace(/url\(\s*(['"]?)#[\w:.-]+\1\s*\)/gi,'');
  if(name.startsWith('on')||['base','src'].includes(name)||name==='href'&&!/^#[\w:.-]+$/.test(attr.value.trim())||/url\(/i.test(localReferences))element.removeAttributeNode(attr);
 }
 for(const style of root.querySelectorAll('style'))if(/@import|@font-face|url\(/i.test(style.textContent??''))style.remove();
 return new XMLSerializer().serializeToString(root);
}
export function saveArtifactBlob(blob:Blob,name:string){
 const url=URL.createObjectURL(blob);
 const anchor=document.createElement('a');
 anchor.href=url;anchor.download=name;anchor.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function renderDiagramPng(svg:string){
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 try{
  const image=new Image();
  image.src=url;
  await image.decode();
  if(!image.naturalWidth||!image.naturalHeight)throw new Error('The diagram has no usable dimensions.');
  const scale=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const drawing=canvas.getContext('2d');
  if(!drawing)throw new Error('PNG export is unavailable.');
  drawing.drawImage(image,0,0,canvas.width,canvas.height);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG export failed.')),'image/png'));
 }finally{URL.revokeObjectURL(url);}
}
export async function printArtifact(element:HTMLElement,title:string){
 const frame=document.createElement('iframe');
 frame.setAttribute('sandbox','allow-same-origin allow-modals');
 frame.style.cssText='position:fixed;width:1px;height:1px;pointer-events:none;opacity:0';
 frame.setAttribute('aria-hidden','true');
 frame.title=title;
 const draft=document.createElement('div');
 draft.append(element.cloneNode(true));
 for(const candidate of [...draft.querySelectorAll('script,iframe,object,embed,form,button,link,style,img,video,audio')])candidate.remove();
 for(const candidate of [...draft.querySelectorAll('*')])for(const attr of [...candidate.attributes])if(attr.name.startsWith('on')||['src','srcset','href','style'].includes(attr.name))candidate.removeAttributeNode(attr);
 const ready=new Promise<void>(resolve=>frame.addEventListener('load',()=>resolve(),{once:true}));
 frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>@page{margin:20mm}body{font:11pt system-ui;color:#222}pre{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse}th,td{padding:4pt;border:1px solid #aaa}</style>'+draft.innerHTML;
 document.body.append(frame);
 try{
  await ready;
  if(!frame.contentWindow)throw new Error('Print preview is unavailable.');
  frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});
  frame.contentWindow.print();
  setTimeout(()=>frame.remove(),120000);
 }catch(error){frame.remove();throw error;}
}
