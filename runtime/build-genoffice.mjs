import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

await build({
 entryPoints:['packages/cli/src/worker-api.ts'],
 outfile:'packages/cli/dist/worker-api.cjs',
 bundle:true,platform:'node',target:'node22',format:'cjs',jsx:'automatic',
 define:{'import.meta.env':'{}','import.meta.url':'__officeImportUrl',__GENOFFICE_VERSION__:JSON.stringify('0.13.886')},
 banner:{js:"const __officeImportUrl = require('node:url').pathToFileURL(__filename).href;"},
 external:['electron','jsdom','mermaid','@rhwp/core'],
 loader:{'.css':'empty','.ttf':'empty','.woff':'empty','.woff2':'empty','.svg':'empty','.png':'empty'},
 plugins:[{
  name:'raw-text',
  setup(builder){
   builder.onResolve({filter:/\?raw$/},args=>({path:resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'raw-text'}));
   builder.onLoad({filter:/.*/,namespace:'raw-text'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
  },
 }],
});
