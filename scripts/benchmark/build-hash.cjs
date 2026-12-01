'use strict';
require('../link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Prints the build hash for a benchmark session: a digest over every file in
// SOURCE_MANIFEST.json, after checking each file on disk still matches it.
// Usage: node scripts/benchmark/build-hash.cjs [source root]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {digestEntries}=require('../../src/core/build-identity.cjs');
function buildHash(root){
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'SOURCE_MANIFEST.json'),'utf8'));
  const mismatched=[];
  for(const entry of manifest.files){
    const file=path.join(root,entry.file);
    const actual=fs.existsSync(file)?crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'):null;
    if(actual!==entry.sha256)mismatched.push(entry.file);
  }
  return {version:manifest.talbyVersion,files:manifest.files.length,mismatched,buildHash:mismatched.length?null:digestEntries(manifest.files)};
}
if(require.main===module){
  const result=buildHash(path.resolve(process.argv[2]||path.join(__dirname,'..','..')));
  console.log(JSON.stringify(result,null,2));
  if(result.mismatched.length)process.exitCode=1;
}
module.exports={buildHash};
