'use strict';
// Downloads the exact on-device AI that Talby ships (llama.cpp runtime and the Qwen3 4B model from
// src/local-ai-manifest.json) into a folder, verifying sizes and SHA-256 sums, for CI checks that
// run the real app with its real model. Already-verified files are kept, so a restored cache costs nothing.
// Usage: node scripts/fetch-local-ai.cjs <folder>
const path=require('node:path');
const {install}=require('../src/core/ai-assets.cjs');
const manifest=require('../src/local-ai-manifest.json');
const dir=path.resolve(process.argv[2]||'');
if(!process.argv[2]){console.error('Usage: node scripts/fetch-local-ai.cjs <folder>');process.exit(2);}
let shown=0;
install({manifest,dir,python:process.env.PYTHON||'python',extractor:path.join(__dirname,'..','audio','install_ai.py'),
  onProgress:({stage,received,total})=>{const pct=Math.floor(received/total*100);if(pct>=shown+10||received===total){shown=pct;console.log(`${stage}: ${pct}% of ${(total/1e6).toFixed(0)} MB`);}}})
  .then(({runtime,model})=>console.log(`On-device AI ready: ${runtime}, ${model}`))
  .catch(error=>{console.error('::error::'+error.message);process.exit(1);});
