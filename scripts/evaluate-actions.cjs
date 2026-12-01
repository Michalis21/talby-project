'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder

const fs = require('node:fs');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {isDeepStrictEqual} = require('node:util');
const sequenceSuite = process.argv.includes('--sequences');
const fixtures = sequenceSuite ?
  require('../tests/fixtures/action-sequences.json').map((fixture,index)=>({id:'sequence-'+(index+1),...fixture})) :
  require('../tests/fixtures/action-scenarios.json');

const now = 200000;
const baseline = process.argv.includes('--rc18-baseline');
const recordBaseline = process.argv.includes('--record-baseline');
const option = name => process.argv.find(arg => arg.startsWith(name+'='))?.slice(name.length+1);
const output = option('--output');
const sourceArg = option('--source');
if(baseline&&!sourceArg)throw new Error('Provide --source=<RC18 source directory> from the released RC18 archive.');
if(recordBaseline&&!sourceArg)throw new Error('Provide --source=<released source directory> to record a baseline.');
const sourceDir = sourceArg ? path.resolve(sourceArg) : path.resolve(__dirname,'..');
const load = filename => require(path.join(sourceDir,filename));
const {version} = load('package.json');
if(baseline&&version!=='1.0.0-rc.18')throw new Error('The baseline source directory must contain Talby 1.0.0-rc.18.');

function createRc18Observer() {
  const {parseIntent,resolveSpotifyFollowup}=load('src/core/intent.cjs');
  const {parseLocalPlan}=load('src/core/plans.cjs');
  const {classifyTask}=load('server/tasks.cjs');
  return (text,{messages,account})=>observeRc18(text,{messages,account,parseIntent,resolveSpotifyFollowup,parseLocalPlan,classifyTask});
}

function observeRc18(text, {messages,account,parseIntent,resolveSpotifyFollowup,parseLocalPlan,classifyTask}) {
  const plan = parseLocalPlan(text);
  let intent = plan ? {type:'plan', steps:plan} : parseIntent(text);
  if (intent.type === 'ai') intent = resolveSpotifyFollowup(text, messages, now) || intent;
  if (intent.type === 'plan') return {route:'workflow', types:intent.steps.map(step=>step.type), browser:intent.steps[0].browser};
  if (intent.type === 'clarify') return {route:'clarification', kind:intent.clarification?.kind, requested:intent.clarification?.requested};
  if (['help','cancel'].includes(intent.type)) return {route:'control',type:intent.type};
  if (intent.type !== 'ai') return {route:'local',...intent};
  // RC18's desktop sent all unmatched requests to local AI if cloud was absent.
  // For cloud, resolve only the code's adapter capability gate, never make a billable call.
  const cloud = account?.configured && account.signedIn && account.plans?.[account.usage?.plan]?.cloudAvailable !== false;
  const decision = classifyTask(text,{budgetMicro:10000,maxOutput:1200});
  if (cloud && decision.required.includes('webSearch')) return {route:'blocked',reason:'unsupported'};
  return {route:'answer',category:cloud?decision.category:'conversation',quality:cloud?decision.quality:'standard',model:cloud?'cloud':'local-text'};
}

function evaluate() {
  const observe = baseline ? createRc18Observer() : load('src/core/request-routing.cjs').previewRoute;
  const cases = fixtures.map(({id,text,expect,anchor,account,historical,redacted})=>{
    const messages = anchor ? [{role:'user',kind:'app',text:anchor.text,time:now-anchor.ageMs}] : [];
    const start = performance.now();
    let actual;
    try { actual = observe(text,{messages,account,now}); }
    catch (error) { actual = {route:'threw',error:error.name}; }
    const elapsedMs = performance.now()-start;
    const mismatched = Object.keys(expect).filter(key=>!isDeepStrictEqual(actual[key],expect[key]));
    return {id,historical:historical===true,redacted:redacted===true,expected:expect,actual,mismatched,pass:mismatched.length===0,elapsedMs:+elapsedMs.toFixed(3)};
  });
  const timings = cases.map(c=>c.elapsedMs).sort((a,b)=>a-b);
  return {schema:1,version,
    scope:baseline?'RC18 parser and dispatch-selection mirror from untouched source. No tools, speech or provider APIs executed.':
      'The routing entry used by the desktop executor. No tools, speech or provider APIs executed.',
    total:cases.length,passed:cases.filter(x=>x.pass).length,
    routeMatches:cases.filter(x=>x.actual.route===x.expected.route).length,
    historical:cases.filter(x=>x.historical).length,historicalPassed:cases.filter(x=>x.historical&&x.pass).length,
    p50DecisionMs:timings[Math.ceil(timings.length*.5)-1],p95DecisionMs:timings[Math.ceil(timings.length*.95)-1],cases};
}
const report=evaluate();
if(output)fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
const {cases,...summary}=report;
console.log(JSON.stringify({...summary,failed:cases.filter(x=>!x.pass).map(({id,mismatched})=>({id,mismatched}))},null,2));
if(!baseline&&!recordBaseline&&report.passed!==report.total)process.exitCode=1;
