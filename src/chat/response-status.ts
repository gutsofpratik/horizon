import {toolFamily} from './tool-families';
const toolLabels:Record<string,string>={
 ask_user:'Asking for your input',image_open:'Reading an image',image_metadata:'Checking image details',image_read:'Reading an image',image_list:'Listing images',image_inspect:'Inspecting an image',image_analyze:'Analyzing an image',
 web_search:'Searching the web',web_fetch:'Reading a web page',web_open:'Opening a web page',
 browser_navigate:'Opening a page',browser_read:'Reading the page',browser_snapshot:'Inspecting the page',
 browser_click:'Interacting with the page',browser_fill:'Filling a form',browser_type:'Entering text on a page',
 files_read:'Reading a file',files_write:'Writing a file',files_edit:'Editing a file',files_search:'Searching files',
 file_search:'Searching files',directory_list:'Listing files',files_list:'Listing files',
 artifact_save:'Saving an artifact',artifact_create:'Creating an artifact',artifact_update:'Updating an artifact',
 document_create:'Creating a document',document_edit:'Editing a document',document_read:'Reading a document',
 spreadsheet_create:'Creating a spreadsheet',spreadsheet_edit:'Editing a spreadsheet',spreadsheet_read:'Reading a spreadsheet',
 slides_create:'Creating a presentation',slides_edit:'Editing a presentation',pdf_create:'Creating a PDF',pdf_read:'Reading a PDF',
 terminal_run:'Running a command',git_diff:'Reviewing changes',git_status:'Checking workspace changes',
 memory_search:'Looking up memories',plan_update:'Updating the plan',plan_create:'Preparing a plan',
};

const completedToolLabels:Record<string,string>={
 ask_user:'Asked for your input',image_open:'Read an image',image_metadata:'Checked image details',image_read:'Read an image',image_list:'Listed images',image_inspect:'Inspected an image',image_analyze:'Analyzed an image',
 web_search:'Searched the web',web_fetch:'Read a web page',web_open:'Opened a web page',
 browser_navigate:'Opened a page',browser_read:'Read the page',browser_snapshot:'Inspected the page',
 files_read:'Read a file',files_write:'Wrote a file',files_edit:'Edited a file',files_search:'Searched files',
 file_search:'Searched files',directory_list:'Listed files',files_list:'Listed files',
 artifact_save:'Saved an artifact',artifact_create:'Created an artifact',artifact_update:'Updated an artifact',
 document_create:'Created a document',document_edit:'Edited a document',document_read:'Read a document',
 spreadsheet_create:'Created a spreadsheet',spreadsheet_edit:'Edited a spreadsheet',spreadsheet_read:'Read a spreadsheet',
 slides_create:'Created a presentation',slides_edit:'Edited a presentation',pdf_create:'Created a PDF',pdf_read:'Read a PDF',
 terminal_run:'Ran a command',git_diff:'Reviewed changes',git_status:'Checked workspace changes',
 memory_search:'Looked up memories',plan_update:'Updated the plan',plan_create:'Prepared a plan',
};

export function toolActivityLabel(name:string,completed=false){
 const family=toolFamily(name);
 return completed?(completedToolLabels[name]??family):(toolLabels[name]??'Using '+family.toLowerCase());
}

export function responsePhaseLabel(message:any,turnPhase?:string,activeTool?:any){
 if(turnPhase==='stopping')return 'Stopping…';
 if(turnPhase==='failed')return 'Response failed';
 if(turnPhase==='interrupted')return 'Stopped';
 if(turnPhase==='awaiting_approval'||!turnPhase&&message.engineStage==='approval')return 'Waiting for your approval…';
 if(turnPhase==='awaiting_answers'||turnPhase==='awaiting_answer')return 'Waiting for your answer…';
 if(activeTool)return (activeTool.phase==='preparing'?'Preparing a tool call':toolActivityLabel(activeTool.name))+'…';
 if(turnPhase==='executing_tools'&&message.engineStage!=='tool_arguments')return 'Processing tool results…';
 switch(message.engineStage){
  case 'loading':case 'loading_model':case 'waiting_for_model':{
   const percent=message.generationProgress?.percent;
   return Number.isFinite(percent)?Math.max(0,Math.min(100,Math.floor(percent)))+'% Model loading':'Model loading…';
  }
  case 'prefill':case 'processing':case 'processing_prompt':
   return message.generationProgress?.cachedTokens>0?'Processing new context…':'Processing conversation context…';
  case 'compacting':return 'Compacting conversation…';
  case 'queued':return 'Waiting for previous response…';
  case 'tool_arguments':return 'Preparing a tool call…';
  case 'reasoning':return 'Thinking…';
  case 'preparing':return 'Preparing the response…';
  case 'decoding':return message.content?'Writing the response…':'Generating…';
 }
 if(message.content)return 'Writing the response…';
 if(turnPhase==='generating'||message.engineStage==='generating')return 'Generating…';
 return 'Preparing the response…';
}
export function prefillProgressLabel(progress:any){
 if(!progress?.promptTokens||!Number.isFinite(progress.processedTokens))return 'Reading the conversation';
 const processed=progress.processedTokens,cached=progress.cachedTokens??0,total=progress.promptTokens;
 if(cached>0)return `${Math.max(0,processed-cached).toLocaleString()} / ${Math.max(0,total-cached).toLocaleString()} new tokens · ${cached.toLocaleString()} reused`;
 return `${processed.toLocaleString()} / ${total.toLocaleString()} prompt tokens`;
}
