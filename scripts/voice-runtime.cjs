'use strict';
// Reuse a working Windows Talby Python distribution in another checkout.
// Usage: node scripts/voice-runtime.cjs <absolute path to the working python.exe>
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const folder=path.join(root,'.runtime'),local=path.join(folder,'Scripts','python.exe');
const source=process.argv[2];
function run(python,args){
  execFileSync(python,['-I','-B',...args],{cwd:root,windowsHide:true,stdio:'inherit',timeout:45000});
}
const check=['-c','import numpy, pocketsphinx, sounddevice, webrtcvad; from faster_whisper import WhisperModel'];
if(process.platform!=='win32')throw Error('Use the Windows developer runtime for this checkout.');
if(!fs.existsSync(local)){
  if(!source||!path.isAbsolute(source)||path.basename(source).toLowerCase()!=='python.exe')
    throw Error('Supply the absolute path to the Python executable from a working Talby runtime.');
  if(fs.existsSync(folder))throw Error('An incomplete .runtime exists. Inspect it before making changes.');
  run(source,check);
  run(source,['-m','venv','--without-pip','--system-site-packages',folder]);
}
run(local,check);
console.log('Local Talby voice libraries loaded. Restart Talby or turn its microphone off and back on.');
