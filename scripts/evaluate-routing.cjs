'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Offline routing benchmark over real Talby requests in English, Greek and mixed
// language. It runs the production desktop router and the gateway classifier with
// no network and no model, so it measures routing decisions only: how much work
// needs no tokens, which tier each request reaches in every mode, and whether
// Local only ever leaks to cloud. Answer quality needs live keys and is not
// measured here. Usage: node scripts/evaluate-routing.cjs
const path=require('node:path');
const {interpretRequest,answerRoute}=require('../src/core/request-routing.cjs');
const {classifyTask}=require('../server/tasks.cjs');
const {qualityFor}=require('../server/intelligence.cjs');
const corpus=require('../tests/fixtures/routing-benchmark.json');
const MODES=['auto','quality','fast','cost','local'];
const cloud={configured:true,signedIn:true,usage:{plan:'p'},plans:{p:{cloudAvailable:true}}};
function decide(text,mode,{localWarm=false}={}){
  const intent=interpretRequest(text,{readClipboard:()=>''});
  if(intent.type!=='ai')return intent.type==='blocked'?'blocked':'deterministic';
  const route=answerRoute(text,cloud,{mode,localReady:true,localWarm});
  if(route.route==='blocked')return 'blocked';
  if(route.model!=='cloud')return 'local';
  const task=classifyTask(text,{budgetMicro:1e6,maxOutput:1200,minimumQuality:route.quality==='high'?'high':'standard'});
  return qualityFor(task,mode)==='high'?'cloud-advanced':'cloud-efficient';
}
function evaluate(items=corpus){
  const rows=items.map(item=>({...item,decisions:Object.fromEntries(MODES.map(m=>[m,decide(item.text,m)]))}));
  const count=(mode,path)=>rows.filter(r=>r.decisions[mode]===path).length;
  const byMode=Object.fromEntries(MODES.map(m=>[m,Object.fromEntries(['deterministic','local','cloud-efficient','cloud-advanced','blocked'].map(p=>[p,count(m,p)]))]));
  const mismatches=rows.filter(r=>r.decisions.auto!==r.expect).map(r=>({text:r.text,expected:r.expect,actual:r.decisions.auto}));
  const leaks=rows.filter(r=>r.decisions.local.startsWith('cloud')).map(r=>r.text);
  const languages=Object.fromEntries(['en','el','mixed'].map(l=>{const set=rows.filter(r=>r.language===l);return [l,{total:set.length,correct:set.filter(r=>r.decisions.auto===r.expect).length}];}));
  return {total:rows.length,autoAccuracy:(rows.length-mismatches.length)/rows.length,byMode,languages,mismatches,localOnlyLeaks:leaks,rows};
}
module.exports={evaluate,decide};
if(require.main===module){
  const r=evaluate();
  console.log(`Routing benchmark: ${r.total} requests, Automatic matches the expected path for ${Math.round(r.autoAccuracy*100)}%.`);
  for(const [l,v] of Object.entries(r.languages))console.log(`  ${l}: ${v.correct}/${v.total}`);
  console.log('Paths by mode (deterministic / local / cloud-efficient / cloud-advanced / blocked):');
  for(const [m,v] of Object.entries(r.byMode))console.log(`  ${m.padEnd(8)} ${Object.values(v).join(' / ')}`);
  console.log(`Local only leaks to cloud: ${r.localOnlyLeaks.length}`);
  for(const x of r.mismatches)console.log(`  mismatch: "${x.text}" expected ${x.expected}, got ${x.actual}`);
  process.exitCode=r.mismatches.length||r.localOnlyLeaks.length?1:0;
}
