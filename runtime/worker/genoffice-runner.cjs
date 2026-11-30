const {readFileSync}=require('node:fs');
process.resourcesPath='/opt/GenOffice/resources';
const {executeOffice}=require('/opt/GenOffice/resources/cli/worker-api.cjs');

async function main(){
 const request=JSON.parse(readFileSync(0,'utf8'));
 const result=await executeOffice(request);
 process.stdout.write(JSON.stringify(result),()=>process.exit(0));
}
main().catch(error=>{
 process.stderr.write(String(error),()=>process.exit(1));
});
