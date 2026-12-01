'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
// The benchmark scorer itself: metric math, proof rules and coverage gating.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {report,editDistance,words,entityMatch,rate}=require('../scripts/benchmark/score.cjs');
const {TrialLog}=require('../scripts/benchmark/trial-log.cjs');
const {buildHash}=require('../scripts/benchmark/build-hash.cjs');

const hash='a'.repeat(64);
const session=(id,extra={})=>({type:'session',sessionId:id,product:'talby',productVersion:'1.0.0-rc.47',buildHash:hash,
  hardware:{tier:'entry',cpu:'fixture'},microphone:'USB fixture',locale:'el-GR',noise:'quiet',state:'warm',mode:'standard',speaker:'S1',listeningSeconds:3600,...extra});
function write(t,records){
  const dir=makeTempDir('bench');t.after(()=>removeTempDir(dir));
  const file=path.join(dir,'log.jsonl');fs.writeFileSync(file,records.map(r=>JSON.stringify(r)).join('\n')+'\n');return file;
}
const trial=(id,extra={})=>({type:'trial',sessionId:'s1',trialId:id,scenarioId:'timer-10m',input:'voice',wakeExpected:true,wakeDetected:true,
  reference:'βάλε χρονόμετρο για δέκα λεπτά',hypothesis:'Βάλε χρονόμετρο για δέκα λεπτά.',entities:['δέκα λεπτά'],
  stages:{capture_start:0,wake:300,endpoint:1500,transcript:1900,intent:1910,dispatch:1950,result:2000,verified:2100},
  action:{matchesExpected:true,proof:{source:'independent',method:'stopwatch',ok:true}},...extra});

test('WER and entity matching ignore case, accents and punctuation, including Greek final sigma',()=>{
  assert.deepEqual(words('Άνοιξε το Σημειωματάριο!'),['ανοιξε','το','σημειωματαριο']);
  assert.equal(editDistance(words('play drake on spotify'),words('play blake on spotify')),1);
  assert.equal(editDistance(words('a b c'),words('')),3);
  assert.equal(entityMatch('Ελένης','πάρε την ελένης τώρα'),true);
  assert.equal(entityMatch('Drake','play drakeo'),false);
});
test('rates carry a Wilson interval and empty samples stay null',()=>{
  assert.deepEqual(rate(0,0),{success:0,total:0,rate:null,ci95:null});
  const r=rate(9,10);assert.equal(r.rate,0.9);assert.ok(r.ci95[0]<0.9&&r.ci95[1]<=1);
});
test('only independent proof counts as action success; engine claims are reported but not counted',t=>{
  const file=write(t,[session('s1'),trial('t1'),trial('t2',{action:{matchesExpected:true,proof:{source:'engine',method:'success-message',ok:true}}}),
    trial('t3',{action:{matchesExpected:false,proof:{source:'independent',method:'observer',ok:true}}})]);
  const [cell]=report([file]).cells;
  assert.deepEqual([cell.actionSuccessIndependentProof.success,cell.actionSuccessIndependentProof.total],[1,3]);
  assert.equal(cell.engineOnlyClaimsNotCounted,1);
  assert.deepEqual(cell.captureToVerifiedMs,{n:1,p50:2100,p95:2100});
});
test('text fixtures and unsupported cases stay out of headline voice numbers',t=>{
  const file=write(t,[session('s1'),trial('t1'),trial('t2',{input:'text-fixture',wakeDetected:false}),
    trial('t3',{unsupported:true,unsupportedReason:'no Greek wake word',wakeDetected:false})]);
  const [cell]=report([file]).cells;
  assert.equal(cell.wakeRecall.total,1);assert.equal(cell.textFixtureTrialsExcluded,1);
  assert.deepEqual(cell.unsupported,[{trialId:'t3',scenarioId:'timer-10m',reason:'no Greek wake word'}]);
  assert.equal(cell.wer,0);assert.equal(cell.entityExactMatch.rate,1);
});
test('false activations are normalised per listening hour',t=>{
  const file=write(t,[session('s1',{listeningSeconds:7200}),{type:'false-activation',sessionId:'s1',at:10},{type:'false-activation',sessionId:'s1',at:20},{type:'false-activation',sessionId:'s1',at:30}]);
  assert.equal(report([file]).cells[0].falseActivationsPerListeningHour,1.5);
});
test('invalid logs are rejected: missing identity, out-of-order stages, mixed Talby builds, unreviewed comparison installs',t=>{
  const file=write(t,[session('s1'),session('s2',{buildHash:'b'.repeat(64)}),session('s3',{buildHash:'short'}),
    session('n1',{product:'nixi'}),trial('t1',{stages:{capture_start:100,wake:50}}),{type:'trial',sessionId:'ghost',input:'voice'}]);
  const result=report([file]);
  assert.equal(result.valid,false);
  for(const fragment of ['buildHash must be','stage timestamps','different builds','installProvenance','unknown session'])
    assert.ok(result.problems.some(p=>p.includes(fragment)),fragment);
});
test('coverage lists every missing locale, noise, tier, speaker and state cell',t=>{
  const file=write(t,[session('s1'),trial('t1')]);
  const result=report([file]);
  assert.equal(result.coverageComplete,false);
  assert.ok(result.coverageGaps.includes('talby | en-US | quiet | entry: no sessions'));
  assert.ok(result.coverageGaps.includes('talby | el-GR | quiet | entry: 1 speaker(s), need 2'));
  assert.ok(result.coverageGaps.includes('talby | el-GR | quiet | entry: no cold session'));
});
test('the trial recorder writes ordered stage timestamps that the scorer accepts',t=>{
  const dir=makeTempDir('bench');t.after(()=>removeTempDir(dir));
  const file=path.join(dir,'run.jsonl'),{type,...fields}=session('s1');
  const log=new TrialLog(file,fields);
  log.start('t1',{scenarioId:'open-notepad',input:'voice',wakeExpected:true});
  for(const stage of ['wake','endpoint','transcript','intent','dispatch','result','verified'])log.mark(stage);
  log.finish({wakeDetected:true,reference:'open notepad',hypothesis:'open notepad',action:{matchesExpected:true,proof:{source:'independent',method:'observer',ok:true}}});
  log.falseActivation();
  const result=report([file]);
  assert.equal(result.valid,true,result.problems.join('; '));
  assert.equal(result.cells[0].actionSuccessIndependentProof.rate,1);
  assert.throws(()=>log.mark('wake'),/No active trial/);
});
test('build hash refuses a tree that no longer matches its manifest',t=>{
  const dir=makeTempDir('hash');t.after(()=>removeTempDir(dir));
  fs.writeFileSync(path.join(dir,'a.txt'),'one');
  const sha=require('node:crypto').createHash('sha256').update('one').digest('hex');
  fs.writeFileSync(path.join(dir,'SOURCE_MANIFEST.json'),JSON.stringify({talbyVersion:'x',files:[{file:'a.txt',bytes:3,sha256:sha}]}));
  assert.match(buildHash(dir).buildHash,/^[a-f0-9]{64}$/);
  fs.writeFileSync(path.join(dir,'a.txt'),'two');
  assert.deepEqual(buildHash(dir),{version:'x',files:1,mismatched:['a.txt'],buildHash:null});
});
test('every benchmark scenario text routes to its expected action in both languages (text check only)',()=>{
  const {previewRoute}=require('../src/core/request-routing.cjs');
  const {scenarios}=require('../scripts/benchmark/scenarios.json');
  for(const s of scenarios)for(const [locale,text] of Object.entries(s.text)){
    const r=previewRoute(text,{messages:[],now:200000}),id=s.id+' '+locale;
    if(s.expected.type==='desktop-split'){assert.equal(r.clarification?.kind??r.kind,'desktop-split',id);continue;}
    assert.equal(r.route,'local',id);assert.equal(r.type,s.expected.type,id);
    for(const key of ['seconds','target','action','play'])if(s.expected[key]!==undefined)assert.equal(r[key],s.expected[key],id+' '+key);
    if(s.expected.labelContains)assert.ok(r.label.includes(s.expected.labelContains[locale]),id+' label');
  }
});

// RC47 review blocker 2: the action denominator is every attempted supported
// action scenario. A missed wake or a trial with no action record is a failure,
// not a trial that quietly drops out of the headline number.
test('a missed wake on an action scenario counts as a failed action',t=>{
  const file=write(t,[session('s1'),trial('t1'),trial('t2',{wakeDetected:false,hypothesis:'',stages:{capture_start:0},action:undefined})]);
  const [cell]=report([file]).cells;
  assert.deepEqual([cell.actionSuccessIndependentProof.success,cell.actionSuccessIndependentProof.total],[1,2]);
  assert.equal(cell.wakeRecall.total,2);assert.equal(cell.wakeRecall.success,1);
  assert.equal(cell.actionsMissingRecord,1);
});
test('a trial with no action record still counts against its scenario',t=>{
  const {action,...noAction}=trial('t2');
  const file=write(t,[session('s1'),trial('t1'),noAction]);
  assert.equal(report([file]).cells[0].actionSuccessIndependentProof.total,2);
});
test('unknown scenarios and per-trial unsupported cherry-picking make the report invalid',t=>{
  const file=write(t,[session('s1'),trial('t1'),trial('t2',{scenarioId:'not-a-scenario'}),
    trial('t3',{unsupported:true,unsupportedReason:'skipped this one'})]);
  const result=report([file]);
  assert.equal(result.valid,false);
  assert.ok(result.problems.some(p=>p.includes('unknown scenario not-a-scenario')));
  assert.ok(result.problems.some(p=>p.includes('timer-10m is marked unsupported in some trials and attempted in others')));
});
