'use strict';
// Completeness/integrity gate, not a substitute for actually reviewing evidence.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {parseArgs}=require('node:util');
const {digestEntries,sourceDigest}=require('../src/core/build-identity.cjs');
const sha=value=>createHash('sha256').update(value).digest('hex');
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const readJSON=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const supplementalRequirements=[{id:'VOICE-LATENCY-001',requirement:'Substantially reduce measured wake-to-listening delay; verify matched before/after timings, negative-phrase rejection, full command capture, separate cold/warm behavior and the actual user microphone.'}];
const pendingSupplemental=()=>supplementalRequirements.map(item=>({...item,status:'FAIL',issue:'Human0.2.10 field report: wake activation lags and recognition remains incorrect with background sound. Final1.0 latency and field acceptance are not verified.',evidence:[]}));
function requirements(source){
  let checkpoint=null,section=null;const counts={},items=[];
  source.split(/\r?\n/).forEach((line,index)=>{
    const group=line.match(/^# CHECKPOINT (\d{2}) —/);if(group){checkpoint=group[1];section=checkpoint;}
    const sub=line.match(/^## (\d{2}\.\d+) /);if(sub)section=sub[1];
    const item=line.match(/^- \[ \] (.+)$/);if(!item)return;
    if(checkpoint===null)throw new Error('Checklist item has no checkpoint.');
    const id=checkpoint+'-'+String(counts[checkpoint]=(counts[checkpoint]||0)+1).padStart(3,'0');
    items.push({id,checkpoint,section,line:index+1,requirement:item[1]});
  });
  if(new Set(items.map(item=>item.checkpoint)).size!==24)throw new Error('All24 original checkpoint groups are required.');
  return items;
}
function initialize(source){return {schema:1,releaseVersion:'1.0.0',checklistSha256:sha(source),sourceDigest:null,artifactSha256:null,items:requirements(source).map(item=>({...item,status:'FAIL',issue:'Not yet verified against the final Talby1.0 release candidate.',evidence:[]})),supplemental:pendingSupplemental()};}
function inspectSupplemental(items,readEvidence){
  const errors=[];
  if(!Array.isArray(items)||items.length!==supplementalRequirements.length)errors.push('Every additional human release requirement must be retained.');
  for(const original of supplementalRequirements){
    const item=items?.find(value=>value.id===original.id);
    if(!item||item.requirement!==original.requirement){errors.push(original.id+': additional requirement missing or changed.');continue;}
    if(!['PASS','FAIL','BLOCKED','N/A'].includes(item.status)){errors.push(item.id+': unsupported status.');continue;}
    if(['FAIL','BLOCKED'].includes(item.status)){errors.push(item.id+': '+item.status);if(!item.issue?.trim())errors.push(item.id+': explain the remaining issue.');continue;}
    if(item.status==='N/A'){errors.push(item.id+': explicitly required voice latency cannot be excluded.');continue;}
    if(!Array.isArray(item.evidence)||!item.evidence.length){errors.push(item.id+': no reviewable evidence.');continue;}
    for(const entry of item.evidence){
      if(typeof entry.file!=='string'||!/^[a-f0-9]{64}$/.test(entry.sha256||'')||!entry.explanation?.trim()){errors.push(item.id+': invalid evidence reference.');continue;}
      try{if(sha(readEvidence(entry.file))!==entry.sha256)errors.push(item.id+': evidence changed after review.');}catch{errors.push(item.id+': evidence unavailable.');}
    }
  }
  return errors;
}
function inspect(ledger,source,readEvidence){
  const expected=requirements(source),errors=[];
  if(ledger?.schema!==1||ledger?.releaseVersion!=='1.0.0'||ledger?.checklistSha256!==sha(source))errors.push('Checklist identity or ledger schema does not match the original1.0 checklist.');
  if(!Array.isArray(ledger?.items)||ledger.items.length!==expected.length)errors.push('Every original checkbox must be retained exactly once.');
  for(let index=0;index<expected.length;index++){
    const item=ledger?.items?.[index],original=expected[index];
    if(!item||Object.keys(original).some(key=>item[key]!==original[key])){errors.push(original.id+': original requirement was removed, reordered or changed.');continue;}
    if(!['PASS','FAIL','BLOCKED','N/A'].includes(item.status)){errors.push(item.id+': unsupported status.');continue;}
    if(item.status==='FAIL'||item.status==='BLOCKED'){errors.push(item.id+': '+item.status);if(typeof item.issue!=='string'||!item.issue.trim())errors.push(item.id+': explain the remaining issue.');continue;}
    if(item.status==='N/A'&&(typeof item.issue!=='string'||item.issue.trim().length<20))errors.push(item.id+': an actual scope justification is required.');
    if(!Array.isArray(item.evidence)||!item.evidence.length){errors.push(item.id+': no reviewable evidence.');continue;}
    for(const evidence of item.evidence){
      if(!evidence||typeof evidence.file!=='string'||!/^[a-f0-9]{64}$/.test(evidence.sha256||'')||typeof evidence.explanation!=='string'||!evidence.explanation.trim()){errors.push(item.id+': invalid evidence reference.');continue;}
      try{if(sha(readEvidence(evidence.file))!==evidence.sha256)errors.push(item.id+': evidence changed after review.');}catch{errors.push(item.id+': evidence unavailable.');}
    }
  }
  errors.push(...inspectSupplemental(ledger?.supplemental,readEvidence));
  if(!/^[a-f0-9]{64}$/.test(ledger?.sourceDigest||''))errors.push('Final release candidate source identity is missing.');
  if(!/^[a-f0-9]{64}$/.test(ledger?.artifactSha256||''))errors.push('Final tested artifact identity is missing.');
  return {ready:errors.length===0,total:expected.length+supplementalRequirements.length,originalTotal:expected.length,supplementalTotal:supplementalRequirements.length,errors};
}
function verify(root,{sourceDigest,artifactSha256}={}){
  const directory=path.join(root,'docs/release-1.0'),source=fs.readFileSync(path.join(directory,'master-acceptance-checklist.md'),'utf8');
  const ledger=JSON.parse(fs.readFileSync(path.join(directory,'acceptance-ledger.json'),'utf8'));
  const result=inspect(ledger,source,file=>{
    if(path.isAbsolute(file))throw new Error('Use repository-relative evidence.');
    const target=path.resolve(root,file),resolved=fs.realpathSync(target);
    if(!target.startsWith(root+path.sep)||resolved!==target||fs.lstatSync(target).isSymbolicLink()||!fs.statSync(target).isFile())throw new Error('Evidence must be an ordinary in-repository file.');
    return fs.readFileSync(target);
  });
  if(sourceDigest&&ledger.sourceDigest!==sourceDigest)result.errors.push('Checklist review belongs to a different source candidate.');
  if(artifactSha256&&ledger.artifactSha256!==artifactSha256)result.errors.push('Checklist review belongs to a different artifact.');
  result.ready=result.errors.length===0;return result;
}
async function hashFile(file){
  const before=fs.lstatSync(file);
  if(!before.isFile()||!before.size)throw new Error('Candidate files must be nonempty regular files.');
  const hash=createHash('sha256');
  for await(const bytes of fs.createReadStream(file))hash.update(bytes);
  const after=fs.lstatSync(file);
  if(!after.isFile()||after.size!==before.size||after.ino!==before.ino||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw new Error('Candidate file changed during verification.');
  return {sha256:hash.digest('hex'),bytes:before.size};
}
function verifyBundleResources(root,bundle){
  const audio=fs.readdirSync(path.join(root,'audio')).filter(name=>/\.(py|txt)$/.test(name)).map(name=>'audio/'+name);
  const browser=readJSON(path.join(root,'src/browser-resources.json')).files.map(entry=>'browser/'+entry.path);
  const desktop=readJSON(path.join(root,'src/desktop-host-manifest.json')).files.map(entry=>'desktop/'+entry.path);
  const sources=[];
  for(const [group,expected] of Object.entries({audio,browser,desktop})){
    const entries=bundle[group];
    if(!Array.isArray(entries)||!expected.length||entries.length!==expected.length||bundle[group+'Files']!==expected.length||new Set(entries.map(entry=>entry?.file)).size!==expected.length)throw new Error('Bundle resource inventory is incomplete.');
    for(const entry of entries){
      const {file,sha256,matches}=entry||{};
      if(matches!==true||!expected.includes(file)||!file.startsWith(group+'/')||file.includes('\\')||file.split('/').some(part=>!part||part==='.'||part==='..')||!validHash(sha256)||sha(fs.readFileSync(path.join(root,file)))!==sha256)throw new Error('Bundle resource evidence does not match current sources.');
      sources.push({file,sha256});
    }
  }
  return sources;
}
async function qualify(root,{artifact,bundleFile}={}){
  if(!artifact||!bundleFile||path.extname(artifact).toLowerCase()!=='.exe')throw new Error('Supply --artifact <Windows executable> and --bundle <verified source bundle>.');
  const version=readJSON(path.join(root,'package.json')).version;
  if(version!=='1.0.0')throw new Error('Final acceptance requires a 1.0.0 source tree.');
  const bundle=readJSON(path.resolve(root,bundleFile));
  if(bundle.version!==version||bundle.metadataMatches!==true||!Array.isArray(bundle.mismatches)||bundle.mismatches.length!==0||typeof bundle.resources!=='string'||!path.isAbsolute(bundle.resources)||!Array.isArray(bundle.checked)||!bundle.checked.length||bundle.files!==bundle.checked.length||bundle.checked.some(entry=>entry?.matches!==true||typeof entry.file!=='string'||!validHash(entry.sha256)))throw new Error('Source bundle comparison is incomplete or does not identify the final version.');
  const currentSourceDigest=sourceDigest(path.join(root,'src'));
  if(digestEntries(bundle.checked)!==currentSourceDigest||bundle.sourceDigest!==currentSourceDigest)throw new Error('Verified source bundle does not match current source bytes.');
  const resources=verifyBundleResources(root,bundle);
  const binary=await hashFile(path.resolve(root,artifact));
  const report=readJSON(path.join(root,'verification',`portable-commands-${version}.json`)),portable=report.portable;
  if(report.version!==version||report.sourceDigest!==currentSourceDigest||report.finalSourceDigest!==currentSourceDigest||!Array.isArray(report.checks)||!report.checks.length||report.checks.some(check=>check?.passed!==true)||!Array.isArray(report.errors)||report.errors.length!==0||portable?.qualified!==true||portable.exitCode!==0||portable.sha256!==binary.sha256||portable.bytes!==binary.bytes)throw new Error('Passing portable execution evidence for this exact candidate is required.');
  const archive=await hashFile(path.join(bundle.resources,'app.asar'));
  const extracted=portable.extracted;
  const expected=[{file:'app.asar',sha256:archive.sha256},...resources];
  if(extracted?.appAsarSha256!==archive.sha256||!Array.isArray(extracted.files)||extracted.files.length!==expected.length||extracted.files.some(entry=>typeof entry?.file!=='string'||!validHash(entry.sha256))||digestEntries(extracted.files)!==digestEntries(expected))throw new Error('Portable execution evidence does not match the verified source bundle resources.');
  const result=verify(root,{sourceDigest:currentSourceDigest,artifactSha256:binary.sha256});
  return {...result,sourceDigest:currentSourceDigest,artifactSha256:binary.sha256,artifactBytes:binary.bytes};
}
async function main(){
  const {values:options}=parseArgs({options:{initialize:{type:'boolean'},'add-supplemental':{type:'boolean'},qualify:{type:'boolean'},artifact:{type:'string'},bundle:{type:'string'}}});
  if([options.initialize,options['add-supplemental'],options.qualify].filter(Boolean).length>1||!options.qualify&&(options.artifact!==undefined||options.bundle!==undefined))throw new Error('Use one release operation at a time. Candidate paths require --qualify.');
  const root=path.resolve(__dirname,'..'),directory=path.join(root,'docs/release-1.0');
  if(options.initialize){const file=path.join(directory,'acceptance-ledger.json');fs.writeFileSync(file,JSON.stringify(initialize(fs.readFileSync(path.join(directory,'master-acceptance-checklist.md'),'utf8')),null,2)+'\n',{flag:'wx'});console.log('Original checklist inventoried; no unverified requirement marked PASS.');}
  else if(options['add-supplemental']){const file=path.join(directory,'acceptance-ledger.json'),ledger=readJSON(file);if(ledger.supplemental!==undefined)throw new Error('Additional requirements already inventoried; preserve the existing review.');ledger.supplemental=pendingSupplemental();fs.writeFileSync(file,JSON.stringify(ledger,null,2)+'\n');console.log('Additional human voice-latency requirement inventoried; original checklist and reviews preserved.');}
  else{
    const result=options.qualify?await qualify(root,{artifact:options.artifact,bundleFile:options.bundle}):verify(root);
    const verdict=result.ready?(options.qualify?'CANDIDATE ACCEPTANCE VERIFIED':'CHECKLIST REVIEW COMPLETE'):'NOT READY TO PUBLISH';
    console.log(JSON.stringify({verdict,total:result.total,originalTotal:result.originalTotal,supplementalTotal:result.supplementalTotal,unresolved:result.errors.length,firstIssues:result.errors.slice(0,5),...(options.qualify?{sourceDigest:result.sourceDigest,artifactSha256:result.artifactSha256}: {})}));
    process.exitCode=result.ready?0:1;
  }
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={requirements,initialize,inspect,verify,qualify,hashFile};
