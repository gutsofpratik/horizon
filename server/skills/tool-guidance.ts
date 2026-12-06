import {ecosystemEnabled} from './ecosystem/sources.ts';
import {canonicalAlias} from './ecosystem/relationships.ts';
import {randomUUID} from 'node:crypto';
import type {ToolContext,ToolRegistry} from '../tools/registry.ts';

export const creationSkills:Record<string,string>={artifact_save:'openclaude-data-and-creative-workflows',spreadsheet_create:'openclaude-spreadsheet-workflow',spreadsheet_edit:'openclaude-spreadsheet-workflow',spreadsheet_chart:'openclaude-spreadsheet-workflow',document_edit:'openclaude-document-workflow',document_create:'openclaude-document-workflow',pdf_edit:'openclaude-document-workflow',slides_create:'openclaude-presentation-workflow',slides_edit:'openclaude-presentation-workflow',artifact_create:'openclaude-data-and-creative-workflows',artifact_draft_start:'openclaude-data-and-creative-workflows',artifact_update:'openclaude-data-and-creative-workflows',artifact_patch:'openclaude-data-and-creative-workflows'};
export async function ensureCreationSkill(name:string,registry:ToolRegistry,ctx:ToolContext){
 const original=creationSkills[name];if(!original)return;const skill_id=await ecosystemEnabled(ctx.app)?canonicalAlias(original??''):original;if(!skill_id||ctx.loadedSkills.has(skill_id))return;
 const result=await registry.execute({id:'creation-skill-'+randomUUID(),name:'skill_load',arguments:{skill_id}},ctx);
 if(result.status!=='succeeded')throw Object.assign(new Error('The required creation workflow could not be loaded: '+(result.error?.message??result.summary)+'. No creation action was executed.'),{code:'CREATION_SKILL_UNAVAILABLE'});
}
