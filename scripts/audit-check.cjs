'use strict';
// Dependency audit gate. Fails on any moderate or worse advisory, except the advisories listed in
// BUILD_ONLY, and only where they reach development and packaging tools, never the shipped app
// (Electron itself and every production dependency). Each exception says why it is safe; remove it
// once a fixed version ships.
// Usage: node scripts/audit-check.cjs [directory]
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const BUILD_ONLY={
  // glob <=14.0.5: an absolute `ignore` pattern is skipped when the root path contains braces.
  // Reached only through electron-builder's packaging helpers, on paths the build controls. Those
  // helpers need glob 7's callback API, and npm's only fix is a breaking electron-builder
  // downgrade. Allowed on 2026-12-08 by the project owner.
  'GHSA-c6wh-w8c3-cv3g':new Set(['glob'])
};
const LEVELS=['info','low','moderate','high','critical'];
const level=s=>LEVELS.indexOf(s);
const advisoryId=x=>String(x.url||'').split('/').pop();

// shipped: names of packages that end up inside the installed app.
function evaluate(report,shipped=new Set(['electron'])){
  const vulns=report.vulnerabilities||{},blocking=[],allowed=[],excused=new Map();
  const isExcused=(name,seen=new Set())=>{
    if(excused.has(name))return excused.get(name);
    if(seen.has(name))return true;seen.add(name);
    const v=vulns[name];if(!v)return true;
    const ok=!shipped.has(name)&&level(v.severity)<level('high')&&v.via.length>0&&v.via.every(x=>typeof x==='string'
      ?isExcused(x,seen)
      :BUILD_ONLY[advisoryId(x)]?.has(name)===true&&level(x.severity)<level('high'));
    excused.set(name,ok);return ok;
  };
  for(const [name,v] of Object.entries(vulns)){
    if(level(v.severity)<level('moderate'))continue;
    const ids=v.via.filter(x=>typeof x==='object').map(advisoryId);
    (isExcused(name)?allowed:blocking).push(`${name} (${v.severity}${ids.length?': '+ids.join(', '):''})`);
  }
  return {blocking,allowed};
}

function shippedPackages(dir){
  let pkg={};try{pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));}catch{}
  return new Set(['electron',...Object.keys(pkg.dependencies||{})]);
}

if(require.main===module){
  const dir=process.argv[2]||'.';
  let report;
  try{report=JSON.parse(execFileSync(process.platform==='win32'?'npm.cmd':'npm',['audit','--json'],{cwd:dir,encoding:'utf8',maxBuffer:32<<20}));}
  catch(error){try{report=JSON.parse(error.stdout||'');}catch{console.error(`npm audit did not return a report in ${dir}.`);process.exit(1);}}
  const {blocking,allowed}=evaluate(report,shippedPackages(dir));
  if(allowed.length)console.log('Allowed build-tool advisories: '+allowed.join('; '));
  if(blocking.length){console.error('Blocking advisories: '+blocking.join('; '));process.exit(1);}
  console.log(`Dependency audit passed (${dir}).`);
}
module.exports={evaluate,shippedPackages,BUILD_ONLY};
