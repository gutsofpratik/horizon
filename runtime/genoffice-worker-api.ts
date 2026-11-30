import {createCommand} from './commands/create'
import {convertCommand} from './commands/convert'
import {docsCommand} from './commands/docs'
import {guideCommand} from './commands/guide'
import {infoCommand} from './commands/info'
import {mergeCommand} from './commands/merge'
import {pdfCommand} from './commands/pdf'
import {renderCommand} from './commands/render'
import {sheetCommand} from './commands/sheet'
import {slidesCommand} from './commands/slides'
import {CliError,type Warning} from './result'
import type {CommandDef} from './registry'

const commands=new Map<string,CommandDef>([
 createCommand,convertCommand,docsCommand,guideCommand,infoCommand,mergeCommand,
 pdfCommand,renderCommand,sheetCommand,slidesCommand,
].map(command=>[command.name,command]))

export async function executeOffice(request:{
 command:string
 positionals:string[]
 flags:Record<string,string|true>
 data?:unknown
}){
 const warnings:Warning[]=[]
 try{
  if(request.command==='pdf-edit'){
   const {editPdf}=await import('./worker-pdf-api')
   return {status:'ok',...await editPdf(request.positionals[0]!,request.positionals[1]!,request.data)}
  }
  if(request.command==='formats')return {status:'ok',summary:convertCommand.options?.find(option=>option.name==='to')?.description}
  const command=commands.get(request.command)
  if(!command)throw new Error('Unknown GenOffice operation')
  const {positionals,flags}=request
  const result=await command.run({positionals,flags:{...flags,json:true}},{
   cwd:process.cwd(),env:process.env,log:()=>{},warn:warning=>warnings.push(warning),
  })
  return {status:'ok',...result,warnings:[...warnings,...(result.warnings??[])]}
 }catch(error){
  if(error instanceof CliError){
   return {status:'error',error:error.reason,message:error.message,suggestion:error.suggestion,detail:error.detail}
  }
  return {status:'error',error:'operation_failed',message:error instanceof Error?error.message:String(error)}
 }
}
