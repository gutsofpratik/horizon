import {z} from 'zod';

export const styleChoice=z.union([z.enum(['balanced','concise','detailed','formal']),z.uuid()]);
const styleEntry=z.object({id:z.uuid(),title:z.string().trim().min(1).max(60),instructions:z.string().trim().min(1).max(800)}).strict();
export const responseStyleSettings=z.object({
 defaultId:styleChoice.default('balanced'),
 custom:z.array(styleEntry).max(20).default([]),
}).strict().superRefine((value,ctx)=>{
 if(new Set(value.custom.map(style=>style.id)).size!==value.custom.length)ctx.addIssue({code:'custom',path:['custom'],message:'Style IDs must be distinct'});
 if(!builtinStyles.some(style=>style.id===value.defaultId)&&!value.custom.some(style=>style.id===value.defaultId)){
  ctx.addIssue({code:'custom',path:['defaultId'],message:'Select an existing style'});
 }
});
export type ResponseStyleSettings=z.infer<typeof responseStyleSettings>;
export const builtinStyles=[
 {id:'balanced',title:'Balanced',instructions:''},
 {id:'concise',title:'Concise',instructions:'Lead with the answer and keep supporting detail brief. Prefer compact paragraphs and short lists.'},
 {id:'detailed',title:'Detailed',instructions:'Explain the rationale and relevant caveats. Organize longer responses into useful sections and include concrete examples when appropriate.'},
 {id:'formal',title:'Formal',instructions:'Use precise, professional language. Structure recommendations and supporting evidence clearly.'},
] as const;

export function availableStyles(config?:ResponseStyleSettings){return [...builtinStyles,...(config?.custom??[])];}
export function appliedStyle(config?:ResponseStyleSettings,selected?:string|null){
 const styles=availableStyles(config);
 return styles.find(style=>style.id===selected)??styles.find(style=>style.id===config?.defaultId)??builtinStyles[0];
}
