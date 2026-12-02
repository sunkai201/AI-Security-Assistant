import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('site',{recursive:true});
await build({entryPoints:['../web/app.mjs'],bundle:true,format:'iife',target:'safari16',outfile:'site/app.js'});
const html=await readFile('../web/index.html','utf8');
await writeFile('site/index.html',html.replace('type="module" src="./app.mjs"','defer src="./app.js"'));
await copyFile('../web/style.css','site/style.css');
await copyFile('../web/vendor/tldts.LICENSE','site/tldts.LICENSE');
