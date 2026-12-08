'use strict';
// Dependency audit gate. Fails on any moderate or worse advisory, except the advisories listed in
// BUILD_ONLY, and only where they reach the installer build tools (electron-builder and its helpers),
// never the shipped app. Each exception says why it is safe; remove it once a fixed version ships.
// Usage: node scripts/audit-check.cjs [directory]
const {execFileSync}=require('node:child_process');
const BUILD_ONLY={
  // glob <=14.0.5: an absolute `ignore` pattern is skipped when the root path contains braces.
  // Reached only through electron-builder (@electron/asar, rimraf) while packaging, on paths the
  // build controls. Both callers need glob 7's callback API, and npm's only fix is a breaking
  // electron-builder downgrade. Allowed on 2026-12-08 by the project owner.
  'GHSA-c6wh-w8c3-cv3g':new Set(['glob'])
};
// Packages that only carry the excused advisory onward: allowed only when every advisory they
// pass on is itself excused.
const BUILD_TOOLS=new Set(['glob','rimraf','temp','@electron/asar','@electron/universal','app-builder-lib','dmg-builder','electron-builder','electron-builder-squirrel-windows','electron-winstaller']);
const LEVELS=['info','low','moderate','high','critical'];
const level=s=>LEVELS.indexOf(s);

function evaluate(report){
  const vulns=report.vulnerabilities||{},blocking=[],allowed=[];
  const excused=new Map();
  const isExcused=(name,seen=new Set())=>{
    if(excused.has(name))return excused.get(name);
    if(seen.has(name))return true;seen.add(name);
    const v=vulns[name];if(!v)return true;
    const ok=BUILD_TOOLS.has(name)&&level(v.severity)<level('high')&&v.via.every(x=>typeof x==='string'
      ?isExcused(x,seen)
      :BUILD_ONLY[String(x.url||'').split('/').pop()]?.has(name)===true&&level(x.severity)<level('high'));
    excused.set(name,ok);return ok;
  };
  for(const [name,v] of Object.entries(vulns)){
    if(level(v.severity)<level('moderate'))continue;
    const ids=v.via.filter(x=>typeof x==='object').map(x=>String(x.url||'').split('/').pop());
    (isExcused(name)?allowed:blocking).push(`${name} (${v.severity}${ids.length?': '+ids.join(', '):''})`);
  }
  return {blocking,allowed};
}

if(require.main===module){
  const dir=process.argv[2]||'.';
  let report;
  try{report=JSON.parse(execFileSync(process.platform==='win32'?'npm.cmd':'npm',['audit','--json'],{cwd:dir,encoding:'utf8',maxBuffer:32<<20}));}
  catch(error){try{report=JSON.parse(error.stdout||'');}catch{console.error(`npm audit did not return a report in ${dir}.`);process.exit(1);}}
  const {blocking,allowed}=evaluate(report);
  if(allowed.length)console.log('Allowed build-tool advisories: '+allowed.join('; '));
  if(blocking.length){console.error('Blocking advisories: '+blocking.join('; '));process.exit(1);}
  console.log(`Dependency audit passed (${dir}).`);
}
module.exports={evaluate,BUILD_ONLY,BUILD_TOOLS};
