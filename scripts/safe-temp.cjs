'use strict';
// Temporary folders for tests and check scripts, and the only code allowed to delete a folder tree.
//
// removeTempDir never calls a recursive delete. It walks the folder itself and:
//   - refuses anything that is not a folder this helper created ("talby-" prefix, directly inside
//     the system temp folder or an explicitly allowed parent, with the owner marker inside);
//   - refuses paths that are relative, contain "." or "..", pass through a link, or are a drive
//     root, the home folder, the working folder, the temp folder itself, or an ancestor of any of them;
//   - removes symbolic links and Windows junctions as links only, so their targets are never touched;
//   - checks that every folder it descends into still resolves inside the temp folder.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');

require('./link-guard.cjs').assertPackageClean(); // refuse to work in a package with links pointing outside it
const MARKER='.talby-temp-owner';
const PACKAGE_ROOT=path.resolve(__dirname,'..');
const owned=new Map();
const real=p=>fs.realpathSync.native(p);
const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const inside=(child,parent)=>{const rel=path.relative(parent,child);return !!rel&&!rel.startsWith('..')&&!path.isAbsolute(rel);};
const refuse=(why,target)=>{throw Object.assign(new Error(`Refused to delete ${JSON.stringify(String(target))}: ${why}.`),{code:'TALBY_UNSAFE_DELETE'});};

function isLink(p){
  let st;try{st=fs.lstatSync(p);}catch{return false;}
  if(st.isSymbolicLink())return true;
  if(!st.isDirectory())return false;
  try{fs.readlinkSync(p);return true;}catch{} // Windows junctions and other reparse points
  try{return !same(real(p),path.resolve(p));}catch{return true;}
}
function protectedPaths(){
  const list=[os.homedir(),process.cwd(),PACKAGE_ROOT,os.tmpdir()];
  try{list.push(real(os.tmpdir()));}catch{}
  return list.filter(Boolean).map(p=>path.resolve(p));
}
function checkParent(parent){
  if(typeof parent!=='string'||!parent||!path.isAbsolute(parent))refuse('the parent folder must be an absolute path',parent);
  const resolved=path.resolve(parent);
  if(path.parse(resolved).root===resolved)refuse('the parent is a drive root',parent);
  if(isLink(resolved)||!same(real(resolved),resolved))refuse('the parent passes through a link',parent);
  for(const p of [os.homedir(),process.cwd(),PACKAGE_ROOT]){const r=path.resolve(p);if(same(r,resolved)||inside(r,resolved))refuse('the parent contains the home, working or package folder',parent);}
  return resolved;
}
// A relative TEMP (for example "node_modules\\work\\tmp") would put fixtures, including the escape-junction
// fixtures, inside the package. Refuse it with one clear message instead of failing tests one by one.
function defaultParent(){
  const t=os.tmpdir();
  if(!path.isAbsolute(t))throw Object.assign(new Error(`TEMP is a relative path (${JSON.stringify(t)}). Set TEMP and TMP to an absolute folder outside the Talby folder, for example D:\\Talby-dev\\tmp.`),{code:'TALBY_TEMP_RELATIVE'});
  const r=real(t);
  if(same(r,PACKAGE_ROOT)||inside(r,PACKAGE_ROOT))throw Object.assign(new Error(`TEMP (${r}) is inside the Talby folder. Set TEMP and TMP to an absolute folder outside it, for example D:\\Talby-dev\\tmp.`),{code:'TALBY_TEMP_INSIDE_PACKAGE'});
  return r;
}

// Creates talby-<prefix>-XXXXXX in the system temp folder (or an explicit, checked parent).
function makeTempDir(prefix='test',{parent}={}){
  if(!/^[a-z0-9-]{1,40}$/i.test(prefix))throw new Error('Invalid temp prefix.');
  const base=parent?checkParent(parent):defaultParent();
  const dir=fs.mkdtempSync(path.join(base,'talby-'+prefix.replace(/^talby-/,'')+'-'));
  const token=crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(dir,MARKER),token,{flag:'wx'});
  owned.set(path.resolve(dir),{token,base});
  return dir;
}
async function makeTempDirAsync(prefix,options){return makeTempDir(prefix,options);}

function checkTarget(dir){
  if(typeof dir!=='string'||!dir.trim())refuse('no path was given',dir);
  if(!path.isAbsolute(dir))refuse('the path is relative',dir);
  if(dir.split(/[\\/]+/).some(s=>s==='.'||s==='..'))refuse('the path contains . or ..',dir);
  const resolved=path.resolve(dir);
  if(path.parse(resolved).root===resolved)refuse('it is a drive root',dir);
  for(const p of protectedPaths())if(same(p,resolved)||inside(p,resolved))refuse('it is, or contains, a protected folder',dir);
  const record=owned.get(resolved);
  if(!record)refuse('it was not created by makeTempDir in this process',dir);
  if(!same(path.dirname(resolved),record.base))refuse('it is not directly inside its temp parent',dir);
  if(!path.basename(resolved).startsWith('talby-'))refuse('it is not a Talby temp folder',dir);
  if(!fs.existsSync(resolved))return null;
  if(isLink(resolved)||!same(real(resolved),resolved))refuse('the path passes through a link',dir);
  let marker;try{marker=fs.readFileSync(path.join(resolved,MARKER),'utf8');}catch{}
  if(marker!==record.token)refuse('its owner marker is missing or different',dir);
  return resolved;
}
function removeLink(p){try{fs.unlinkSync(p);}catch(error){if(['EPERM','EISDIR','EACCES'].includes(error.code))fs.rmdirSync(p);else throw error;}}
function walk(dir,root){
  for(const name of fs.readdirSync(dir)){
    const p=path.join(dir,name);
    if(!inside(p,root))refuse('an entry resolved outside the temp folder',p);
    if(isLink(p)){removeLink(p);continue;}
    const st=fs.lstatSync(p);
    if(st.isDirectory()){
      if(!same(real(p),p)||!inside(real(p),root))refuse('a folder resolved outside the temp folder',p);
      walk(p,root);fs.rmdirSync(p); // never recursive
    }else fs.unlinkSync(p);
  }
}
// Deletes a folder made by makeTempDir. Returns true when it was removed, false when it was already gone.
function removeTempDir(dir){
  const root=checkTarget(dir);
  if(!root){owned.delete(path.resolve(dir));return false;}
  walk(root,root);fs.rmdirSync(root);owned.delete(root);return true;
}
// Copies a folder tree for a throwaway app copy. Links and junctions are skipped, never followed.
function copyTree(from,to,{skip=new Set()}={}){
  for(const name of fs.readdirSync(from)){
    if(skip.has(name))continue;
    const src=path.join(from,name),dest=path.join(to,name);
    if(isLink(src))continue;
    const st=fs.lstatSync(src);
    if(st.isDirectory()){fs.mkdirSync(dest);copyTree(src,dest);}
    else if(st.isFile())fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
  }
}
module.exports={makeTempDir,makeTempDirAsync,removeTempDir,copyTree,isLink,MARKER};
