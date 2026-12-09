export type WorkspaceMode='chat'|'cowork'|'code';
export type TutoringMode='adaptive'|'direct'|'socratic';
export const workspaceProfiles={
 chat:{id:'chat',label:'Chat',title:'What’s on your mind?',description:'',placeholder:'Ask anything, or tell me what you want to learn…',tools:['web','memory'],examples:[]},
 cowork:{id:'cowork',label:'Work',title:'What are we working on?',description:'',placeholder:'Describe the work and the output you need…',tools:['file','web','documents','sheets','slides'],examples:[]},
 code:{id:'code',label:'Code',title:'What are we building?',description:'',placeholder:'Describe a bug, feature, or repository question…',tools:['code','git'],examples:[]},
} as const;
export const workspaceMode=(value:unknown):WorkspaceMode=>value==='code'||value==='cowork'?value:'chat';
