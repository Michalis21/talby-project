'use strict';
// Refuses to package Windows helpers whose source changed after they were compiled. Talby checks
// each helper against these manifests at run time and would refuse a stale one ("Windows helper
// integrity check failed"), so a stale build would ship with window reading and app control broken.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..');
const MANIFESTS=[['src/desktop-host-manifest.json','desktop','npm run build:desktop-host'],['src/system-host-manifest.json','desktop','npm run build:system-host'],['src/browser-host-manifest.json','browser',null]];
function stale(root=ROOT){
  const problems=[];
  for(const [rel,base,fix] of MANIFESTS){
    const file=path.join(root,rel);if(!fs.existsSync(file))continue;
    let manifest;try{manifest=JSON.parse(fs.readFileSync(file,'utf8'));}catch{problems.push(`${rel} cannot be read.`);continue;}
    for(const item of manifest.files||[]){
      if(typeof item.path!=='string'||typeof item.sha256!=='string')continue;
      const target=path.join(root,base,item.path);
      let bytes;try{bytes=fs.readFileSync(target);}catch{problems.push(`${base}/${item.path} is missing.${fix?` Run ${fix} on Windows.`:''}`);continue;}
      if(bytes.length!==item.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==item.sha256)problems.push(`${base}/${item.path} does not match ${rel}.${fix?` Run ${fix} on Windows, then build again.`:''}`);
    }
  }
  return problems;
}
if(require.main===module){const p=stale();if(p.length){console.error('Talby will not package out-of-date Windows helpers:\n- '+p.join('\n- '));process.exitCode=1;}else console.log('Windows helpers match their manifests.');}
module.exports={stale};
