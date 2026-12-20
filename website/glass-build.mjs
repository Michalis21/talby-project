// Standalone engine only. No UI SDK, DOM snapshots or React runtime.
import {buildSync} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
export function glassBundle(desktop=false){
  const license=readFileSync(root+'vendor/liquid-glass/LICENSE','utf8');
  return buildSync({
    stdin:{contents:'export { SPRINGS, stepSpring, rubberBand'+(desktop?', getGlassEngine, surfaceColorOf':'')+" } from './vendor/liquid-glass/engine.ts'",resolveDir:root},
    format:'iife',globalName:'TalbyGlass',bundle:true,treeShaking:true,
    banner:{js:'/*! Liquid Glass UI · eb79ea775ff7f099145a2731c4468dc756337fbf\n'+license+' */'},
    write:false,minify:true,target:'es2022'
  }).outputFiles[0].text;
}
if(process.argv.includes('--write-desktop')){
  writeFileSync(root+'../src/ui/glass-vendor.js',glassBundle(true));
}
