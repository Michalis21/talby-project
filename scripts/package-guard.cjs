'use strict';
// Refuses to build an installer when a folder that feeds the package holds test leftovers:
// any link (even one pointing inside the package), a work/tmp folder, or a folder made by
// scripts/safe-temp.cjs. Test fixtures once landed in .local-ai\work\tmp because of a relative
// TEMP, including an escape junction; nothing like that may ever be copied into a release.
// Usage: node scripts/package-guard.cjs  (exit 1 and a list when unsafe). Runs before build and dist.
const fs=require('node:fs'),path=require('node:path');
const {PACKAGE_ROOT}=require('./link-guard.cjs');
const {MARKER}=require('./safe-temp.cjs');
const SOURCES=['src','audio','.voice-runtime','.voice-model','.local-ai','notices','browser','desktop'];
function isLink(p){try{const st=fs.lstatSync(p);if(st.isSymbolicLink())return true;if(st.isDirectory()){try{fs.readlinkSync(p);return true;}catch{}}}catch{}return false;}
function findLeftovers(root=PACKAGE_ROOT,{sources=SOURCES,limit=50}={}){
  const found=[];
  for(const source of sources){
    const start=path.join(root,source);if(!fs.existsSync(start))continue;
    const stack=[start];
    while(stack.length&&found.length<limit){
      const dir=stack.pop();let names;try{names=fs.readdirSync(dir);}catch{continue;}
      for(const name of names){
        const p=path.join(dir,name),rel=path.relative(root,p);
        if(isLink(p)){found.push({path:rel,why:'link'});continue;}
        let st;try{st=fs.lstatSync(p);}catch{continue;}
        // Licence guard (LEGAL_AND_LICENSING_REGISTER.md): PyAV's wheel bundles GPL FFmpeg codecs, and
        // openWakeWord/Piper assets carry non-commercial or unchecked licences. None of them may ship.
        if(/openwakeword|^piper(?:[-_.]|$)/i.test(name)){found.push({path:rel,why:'asset with an unchecked or non-commercial licence'});continue;}
        if(st.isDirectory()&&(name==='av.libs'||(name==='av'&&path.basename(dir).toLowerCase()==='site-packages'))){found.push({path:rel,why:'PyAV with GPL codecs (excluded by package-voice.py)'});continue;}
        if(!st.isDirectory()){if(name===MARKER)found.push({path:rel,why:'test temp marker'});continue;}
        if(name.toLowerCase()==='tmp'&&path.basename(dir).toLowerCase()==='work'){found.push({path:rel,why:'work\\tmp folder'});continue;}
        if(/^talby-[a-z0-9-]+-[A-Za-z0-9]{6}$/.test(name)&&fs.existsSync(path.join(p,MARKER))){found.push({path:rel,why:'test temp folder'});continue;}
        stack.push(p);
      }
    }
  }
  return found;
}
function assertPackageSourcesClean(root=PACKAGE_ROOT){
  const found=findLeftovers(root);if(!found.length)return true;
  throw Object.assign(new Error('Stopped: test leftovers are inside folders that go into the installer. Remove them by hand, then build again:\n'+found.map(f=>`  ${f.path}  (${f.why})`).join('\n')),{code:'TALBY_PACKAGE_LEFTOVERS',found});
}
module.exports={findLeftovers,assertPackageSourcesClean,SOURCES};
if(require.main===module){try{assertPackageSourcesClean();console.log('Package sources are clean.');}catch(error){console.error(error.message);process.exit(1);}}
