'use strict';
require('../link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Scores benchmark logs (JSON lines) into a reproducible reliability report.
// Usage: node scripts/benchmark/score.cjs <log.jsonl>... [--output=report.json]
// Records: {"type":"session",...}, {"type":"trial",...}, {"type":"false-activation",...}
// See scripts/benchmark/README.md for the record fields.
const fs=require('node:fs');
const path=require('node:path');

const STAGES=['capture_start','wake','endpoint','transcript','intent','dispatch','result','verified'];
const SESSION_FIELDS=['sessionId','product','productVersion','buildHash','hardware','microphone','locale','noise','state','mode','speaker','listeningSeconds'];

function fold(text){
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()
    .replace(/ς/g,'σ').replace(/[^\p{L}\p{N}\s]+/gu,' ').replace(/\s+/g,' ').trim();
}
function words(text){const value=fold(text);return value?value.split(' '):[];}
function editDistance(a,b){
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const current=[i];
    for(let j=1;j<=b.length;j++)current[j]=Math.min(previous[j]+1,current[j-1]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    previous=current;
  }
  return previous[b.length];
}
function entityMatch(entity,hypothesis){
  const needle=fold(entity),hay=' '+fold(hypothesis)+' ';
  return needle.length>0&&hay.includes(' '+needle+' ');
}
function percentile(sorted,p){return sorted.length?sorted[Math.ceil(sorted.length*p)-1]:null;}
// Wilson score interval, so small samples are not reported as certain.
function rate(success,total){
  if(!total)return {success,total,rate:null,ci95:null};
  const z=1.96,p=success/total,d=1+z*z/total,c=(p+z*z/(2*total))/d,h=z*Math.sqrt(p*(1-p)/total+z*z/(4*total*total))/d;
  return {success,total,rate:+p.toFixed(4),ci95:[+Math.max(0,c-h).toFixed(4),+Math.min(1,c+h).toFixed(4)]};
}

function parse(files){
  const records=[],problems=[];
  for(const file of files){
    fs.readFileSync(file,'utf8').split('\n').forEach((line,index)=>{
      if(!line.trim())return;
      try{records.push({...JSON.parse(line),_at:path.basename(file)+':'+(index+1)});}
      catch{problems.push(path.basename(file)+':'+(index+1)+' is not valid JSON');}
    });
  }
  return {records,problems};
}

function validate(records,problems,scenarios){
  const sessions=new Map();
  for(const r of records.filter(r=>r.type==='session')){
    const missing=SESSION_FIELDS.filter(k=>r[k]===undefined||r[k]===null||r[k]==='');
    if(missing.length)problems.push(r._at+' session missing '+missing.join(', '));
    if(!/^[a-f0-9]{64}$/.test(r.buildHash||''))problems.push(r._at+' buildHash must be a SHA-256 hex digest');
    if(!r.hardware?.tier)problems.push(r._at+' hardware.tier is required');
    if(r.product!=='talby'&&!r.installProvenance?.sha256)problems.push(r._at+' comparison product needs reviewed installProvenance with sha256');
    if(sessions.has(r.sessionId))problems.push(r._at+' duplicate sessionId '+r.sessionId);
    sessions.set(r.sessionId,r);
  }
  for(const r of records.filter(r=>r.type!=='session')){
    if(!sessions.has(r.sessionId))problems.push(r._at+' refers to unknown session '+r.sessionId);
    if(r.type!=='trial')continue;
    if(!['voice','text-fixture'].includes(r.input))problems.push(r._at+' input must be voice or text-fixture');
    if(scenarios&&!scenarios.has(r.scenarioId))problems.push(r._at+' refers to unknown scenario '+r.scenarioId);
    const times=STAGES.filter(s=>r.stages?.[s]!==undefined).map(s=>r.stages[s]);
    if(times.some(t=>!Number.isFinite(t))||times.some((t,i)=>i&&t<times[i-1]))problems.push(r._at+' stage timestamps must be numeric milliseconds in stage order');
  }
  // A scenario is either unsupported for a product in a cell or attempted;
  // marking only the failed attempts unsupported would inflate the headline.
  const marks=new Map();
  for(const r of records.filter(r=>r.type==='trial'&&r.input==='voice'&&sessions.has(r.sessionId))){
    const key=cellKey(sessions.get(r.sessionId))+' | '+r.scenarioId,m=marks.get(key)||{unsupported:0,attempted:0};
    m[r.unsupported?'unsupported':'attempted']++;marks.set(key,m);
  }
  for(const [key,m] of marks)if(m.unsupported&&m.attempted)problems.push(key.split(' | ').pop()+' is marked unsupported in some trials and attempted in others ('+key.split(' | ').slice(0,4).join(' | ')+')');
  return sessions;
}

function cellKey(s){return [s.product,s.locale,s.noise,s.hardware?.tier].join(' | ');}

function score(records,sessions,scenarios){
  const cells=new Map();
  const cell=s=>{const key=cellKey(s);if(!cells.has(key))cells.set(key,{key,product:s.product,locale:s.locale,noise:s.noise,tier:s.hardware?.tier,
    buildHashes:new Set(),speakers:new Set(),states:new Set(),listeningSeconds:0,falseActivations:0,wake:[0,0],refWords:0,edits:0,entities:[0,0],action:[0,0],
    engineOnlyClaims:0,missingAction:0,latencies:[],unsupported:[],fixtureTrials:0});return cells.get(key);};
  for(const s of sessions.values()){const c=cell(s);c.buildHashes.add(s.buildHash);c.speakers.add(s.speaker);c.states.add(s.state);c.listeningSeconds+=Number(s.listeningSeconds)||0;}
  for(const r of records){
    const s=sessions.get(r.sessionId);if(!s)continue;const c=cell(s);
    if(r.type==='false-activation'){c.falseActivations++;continue;}
    if(r.type!=='trial')continue;
    // Single-text fixtures never enter headline voice reliability.
    if(r.input==='text-fixture'){c.fixtureTrials++;continue;}
    if(r.unsupported){c.unsupported.push({trialId:r.trialId,scenarioId:r.scenarioId,reason:r.unsupportedReason||'not supported'});continue;}
    if(r.wakeExpected){c.wake[1]++;if(r.wakeDetected)c.wake[0]++;}
    if(typeof r.reference==='string'){
      const ref=words(r.reference);c.refWords+=ref.length;c.edits+=editDistance(ref,words(r.hypothesis??''));
      for(const e of r.entities||[]){c.entities[1]++;if(entityMatch(e,r.hypothesis??''))c.entities[0]++;}
    }
    // Every attempted scenario that expects an action is in the denominator,
    // including a missed wake or a trial the operator logged without an action.
    const expectsAction=r.action!==undefined||Boolean(scenarios?.get(r.scenarioId)?.expected);
    if(expectsAction&&!r.action){c.action[1]++;c.missingAction++;}
    else if(r.action){
      c.action[1]++;
      const proof=r.action.proof||{};
      const ok=proof.source==='independent'&&proof.ok===true&&r.action.matchesExpected===true;
      if(ok){c.action[0]++;if(Number.isFinite(r.stages?.capture_start)&&Number.isFinite(r.stages?.verified))c.latencies.push(r.stages.verified-r.stages.capture_start);}
      else if(proof.source==='engine'&&proof.ok===true)c.engineOnlyClaims++;
    }
  }
  return [...cells.values()].sort((a,b)=>a.key<b.key?-1:1).map(c=>{
    const lat=c.latencies.sort((a,b)=>a-b);
    return {product:c.product,locale:c.locale,noise:c.noise,hardwareTier:c.tier,buildHashes:[...c.buildHashes],speakers:c.speakers.size,states:[...c.states].sort(),
      wakeRecall:rate(...c.wake),
      falseActivationsPerListeningHour:c.listeningSeconds?+(c.falseActivations/(c.listeningSeconds/3600)).toFixed(3):null,
      listeningHours:+(c.listeningSeconds/3600).toFixed(3),falseActivations:c.falseActivations,
      wer:c.refWords?+(c.edits/c.refWords).toFixed(4):null,referenceWords:c.refWords,
      entityExactMatch:rate(...c.entities),
      actionSuccessIndependentProof:rate(...c.action),engineOnlyClaimsNotCounted:c.engineOnlyClaims,actionsMissingRecord:c.missingAction,
      captureToVerifiedMs:{n:lat.length,p50:percentile(lat,.5),p95:percentile(lat,.95)},
      unsupported:c.unsupported,textFixtureTrialsExcluded:c.fixtureTrials};
  });
}

function coverage(cells,matrix){
  const gaps=[];
  const products=[...new Set(cells.map(c=>c.product))];
  for(const product of products)for(const locale of matrix.locales)for(const noise of matrix.noise)for(const tier of matrix.hardwareTiers){
    const c=cells.find(x=>x.product===product&&x.locale===locale&&x.noise===noise&&x.hardwareTier===tier);
    const label=[product,locale,noise,tier].join(' | ');
    if(!c){gaps.push(label+': no sessions');continue;}
    if(c.speakers<matrix.minSpeakers)gaps.push(label+': '+c.speakers+' speaker(s), need '+matrix.minSpeakers);
    for(const state of matrix.states)if(!c.states.includes(state))gaps.push(label+': no '+state+' session');
    if(!c.listeningHours)gaps.push(label+': no listening time for false activations');
  }
  return gaps;
}

function report(files,{matrix=require('./scenarios.json').matrix,scenarioList=require('./scenarios.json').scenarios}={}){
  const scenarios=new Map(scenarioList.map(s=>[s.id,s]));
  const {records,problems}=parse(files);
  const sessions=validate(records,problems,scenarios);
  const cells=score(records,sessions,scenarios);
  const hashes=[...new Set([...sessions.values()].map(s=>s.buildHash))];
  const talbyHashes=[...new Set([...sessions.values()].filter(s=>s.product==='talby').map(s=>s.buildHash))];
  if(talbyHashes.length>1)problems.push('Talby sessions come from '+talbyHashes.length+' different builds; score one build per report.');
  const gaps=coverage(cells,matrix);
  return {schema:1,generatedFrom:files.map(f=>path.basename(f)),buildHashes:hashes,valid:problems.length===0,problems,
    coverageComplete:gaps.length===0,coverageGaps:gaps,cells};
}

if(require.main===module){
  const files=process.argv.slice(2).filter(a=>!a.startsWith('--'));
  const output=process.argv.find(a=>a.startsWith('--output='))?.slice(9);
  if(!files.length){console.error('Usage: node scripts/benchmark/score.cjs <log.jsonl>... [--output=report.json]');process.exit(2);}
  const result=report(files);
  const text=JSON.stringify(result,null,2)+'\n';
  if(output)fs.writeFileSync(output,text);
  process.stdout.write(text);
  if(!result.valid)process.exitCode=1;
}
module.exports={report,fold,words,editDistance,entityMatch,rate,percentile};
