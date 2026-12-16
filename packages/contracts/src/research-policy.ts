import {z} from 'zod';
function normalizeHost(input:string){
 if(!/^[\p{L}\p{N}.-]+$/u.test(input))return '';
 try{return new URL('https://'+input).hostname.toLowerCase().replace(/\.$/,'');}catch{return '';}
}
const domains=z.array(z.string().trim().min(1).max(253).transform(normalizeHost)
 .refine(value=>value.includes('.')&&!value.includes('..')&&value.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),'Enter a domain such as example.com'))
 .max(30).transform(values=>[...new Set(values)]);
export const researchSourcePolicy=z.object({maxSources:z.number().int().min(1).max(200).optional(),include:domains.default([]),exclude:domains.default([])}).strict();
export type ResearchSourcePolicy=z.infer<typeof researchSourcePolicy>;

export function permitsResearchHost(host:string,policy?:ResearchSourcePolicy){
 if(!policy)return true;
 const candidate=host.toLowerCase().replace(/\.$/,'');
 const matches=(domain:string)=>candidate===domain||candidate.endsWith('.'+domain);
 return (!policy.include.length||policy.include.some(matches))&&!policy.exclude.some(matches);
}
