import type {ReactNode} from 'react';

const shapes:Record<string,ReactNode>={
 question:<><path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/><path d="M10 9a2 2 0 1 1 2.4 2c-.4.1-.4.6-.4 1"/><circle cx="12" cy="14" r=".75" fill="currentColor" stroke="none"/></>,
 answer:<><path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/><path d="m8.5 10.5 2.3 2.3 4.7-4.7"/></>,
 permission:<><path d="m12 3 7 3.2v5c0 4.4-2.8 7.5-7 9.8-4.2-2.3-7-5.4-7-9.8v-5L12 3Z"/><path d="M12 10v4"/><circle cx="12" cy="8" r=".7" fill="currentColor" stroke="none"/></>,
 plan:<><path d="M7 4.5h10a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/><path d="m8 9 1 1 2-2m2 2h3m-8 5h2m3 0h3"/></>,
 web:<><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.8" ry="8.5"/><path d="M4.8 7.7c3.9 2.4 10.5 2.4 14.4 0M4.8 16.3c3.9-2.4 10.5-2.4 14.4 0"/></>,
 browser:<><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17m-9 4.5 4.5 3 1-4.5-5.5 1.5Z"/></>,
 files:<><path d="M6.5 3.5h6l5 5V19a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z"/><path d="M12.5 3.5v5h5M8.5 13h5.5m-5.5 3.5h5.5"/></>,
 folder:<><path d="M3.5 8V6a1.5 1.5 0 0 1 1.5-1.5h4l2 2H19A1.5 1.5 0 0 1 20.5 8v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18zM3.5 9.5h17"/></>,
 search:<><circle cx="10.5" cy="10.5" r="5.7"/><path d="m14.7 14.7 4.2 4.2"/></>,
 terminal:<><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m7.5 9 3 3-3 3m5.5 0h3.5"/></>,
 computer:<><rect x="3.5" y="4.5" width="17" height="11" rx="2"/><path d="M12 15.5v4m-4.5 0h9m-7-12 4 3-1.5 1.5"/></>,
 thinking:<><path d="M4.5 10.5c0-3.3 2.7-6 6-6h3a6 6 0 1 1 0 12h-2l-4 3v-3.8a6 6 0 0 1-3-5.2Z"/><path d="M8.5 10.5h7m-5 3h3"/></>,
 progress:<path d="M19.5 12a7.5 7.5 0 1 1-7.5-7.5"/>,
 alert:<><circle cx="12" cy="12" r="8"/><path d="M12 8v4.5m0 3.5v.1"/></>,
 stop:<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>,
 check:<path d="m5.5 12 4.2 4.2 8.8-8.8"/>,
 chevron:<path d="m7 10 5 5 5-5"/>,
 tool:<><path d="M14 5a4.5 4.5 0 0 0-5.4 5.9l-4 4a2 2 0 1 0 2.8 2.8l4-4A4.5 4.5 0 0 0 17.5 8l-2.7 2.7-2.5-2.5L15 5.5Z"/></>,
};

export function ActivityGlyph({kind,size=16}:{kind:keyof typeof shapes;size?:number}){
 return <svg data-glyph={kind} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[kind]??shapes.tool}</svg>;
}

export function toolGlyph(name:string){
 if(name==='ask_user')return 'question';
 if(name==='discover_tools'||name==='code_search')return 'search';
 if(name.startsWith('web_'))return 'web';
 if(name.startsWith('browser_'))return 'browser';
 if(name.startsWith('computer_'))return 'computer';
 if(/^(terminal|shell|python|git)_/.test(name))return 'terminal';
 if(/^(directory|retrieval)_|^(file|files)_(search|list|find)/.test(name))return 'folder';
 if(/^(artifact|file|files|document|pdf|spreadsheet|slides)_/.test(name))return 'files';
 if(name.startsWith('plan_'))return 'plan';
 return 'tool';
}

export function ToolIcon({name='',size=16}:{name?:string;size?:number}){
 return <ActivityGlyph kind={toolGlyph(name)} size={size}/>;
}
