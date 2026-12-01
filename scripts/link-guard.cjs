'use strict';
// Refuses to run tests or scripts when the package folder contains a symbolic link or Windows
// junction that points outside the package. Copying such a link and then deleting the copy can
// delete whatever the link points at, so nothing runs until the link is removed.
//
// Used three ways:
//   node --require ./scripts/link-guard.cjs --test …   (npm test, every test process)
//   require('./link-guard.cjs').assertPackageClean()      (first line of every script)
//   node scripts/link-guard.cjs                           (manual check; exit code 1 when unsafe)
// node_modules is not walked (npm manages it); a node_modules that is itself a link out of the
// package is still refused. Put shared modules in a parent folder instead, which Node also finds.
const fs=require('node:fs'),path=require('node:path');

const PACKAGE_ROOT=path.resolve(__dirname,'..');
const SKIP_INSIDE=new Set(['node_modules','.git']);
const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const inside=(child,parent)=>{if(same(child,parent))return true;const rel=path.relative(parent,child);return !!rel&&!rel.startsWith('..')&&!path.isAbsolute(rel);};

function linkTarget(p){
  let st;try{st=fs.lstatSync(p);}catch{return null;}
  let raw=null;
  if(st.isSymbolicLink()){try{raw=fs.readlinkSync(p);}catch{raw='';}}
  else if(st.isDirectory()){try{raw=fs.readlinkSync(p);}catch{return null;}} // junctions and other reparse points on Windows
  else return null;
  return raw===''?'':path.resolve(path.dirname(p),raw.replace(/^\\\\\?\\/,''));
}
// Lists every link under root whose target is outside root (or cannot be read).
function findEscapingLinks(root=PACKAGE_ROOT,{limit=50}={}){
  const base=path.resolve(root);let realBase=base;try{realBase=fs.realpathSync.native(base);}catch{}
  const found=[];const stack=[base];
  while(stack.length&&found.length<limit){
    const dir=stack.pop();let names;try{names=fs.readdirSync(dir);}catch{continue;}
    for(const name of names){
      const p=path.join(dir,name);const target=linkTarget(p);
      if(target!==null){
        let real=target;try{real=fs.realpathSync.native(target);}catch{}
        if(!target||!(inside(target,base)||inside(real,realBase)))found.push({link:path.relative(base,p),target:target||'(unreadable)'});
        continue; // never walk through a link
      }
      if(dir===base&&SKIP_INSIDE.has(name))continue;
      let st;try{st=fs.lstatSync(p);}catch{continue;}
      if(st.isDirectory())stack.push(p);
    }
  }
  return found;
}
function assertPackageClean(root=PACKAGE_ROOT){
  const found=findEscapingLinks(root);
  if(!found.length)return true;
  const list=found.map(x=>`  ${x.link} -> ${x.target}`).join('\n');
  throw Object.assign(new Error(`Stopped: the Talby folder contains links that point outside it. Copying or cleaning up a link can delete what it points at, so tests and scripts will not run until these are removed (delete the link itself, e.g. "rmdir <link>" for a junction, never with /s):\n${list}`),{code:'TALBY_ESCAPING_LINK',found});
}
module.exports={findEscapingLinks,assertPackageClean,PACKAGE_ROOT};

// Checked on every load: preloaded with --require, run directly, or required by a script.
// On failure it prints the reason and exits with code 1 before anything else runs.
try{assertPackageClean();if(require.main===module)console.log('No links point outside the Talby folder.');}
catch(error){console.error(error.message);process.exit(1);}
