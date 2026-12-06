const {readFileSync}=require('node:fs');
const {join}=require('node:path');
process.resourcesPath=process.env.HORIZON_GENOFFICE_RESOURCES??'/opt/GenOffice/resources';
const {executeOffice}=require(join(process.resourcesPath,'cli','worker-api.cjs'));

async function main(){
 const request=JSON.parse(readFileSync(0,'utf8'));
 const result=await executeOffice(request);
 process.stdout.write(JSON.stringify(result),()=>process.exit(0));
}
main().catch(error=>{
 process.stderr.write(String(error),()=>process.exit(1));
});
