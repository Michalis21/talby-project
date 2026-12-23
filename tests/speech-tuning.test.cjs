'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {SpeechTuning,choices,best}=require('../src/core/speech-tuning.cjs');
const cpus=n=>Array.from({length:n},()=>({model:'Test CPU'}));
function pc(t,{cores=12,times={4:1,6:.8,8:.7}}={}){
  const dir=makeTempDir('speech-tuning-');t.after(()=>removeTempDir(dir));const model=path.join(dir,'model');fs.mkdirSync(model);fs.writeFileSync(path.join(model,'model.bin'),'x'.repeat(50));
  const p={dir,model,runs:[],hold:false,times};
  p.spawn=(python,args)=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.kill=()=>setImmediate(()=>child.emit('close',null));p.runs.push(args);
    if(!p.hold)setImmediate(()=>{for(const n of args.at(-1).split(','))if(p.times[n])child.stdout.emit('data',JSON.stringify({threads:Number(n),seconds:p.times[n]})+'\n');child.emit('close',0);});return child;};
  p.make=(more={})=>new SpeechTuning({file:path.join(dir,'tuning.json'),python:'python',script:'tune.py',model:()=>model,cpus:cpus(cores),spawnProcess:p.spawn,...more});
  return p;
}
test('small processors keep the usual number, larger ones get a few to compare',()=>{
  assert.deepEqual([2,4,5,6,8,12,24].map(choices),[null,null,null,[4,5],[4,6],[4,6,8],[4,6,8]]);
  assert.equal(best([{threads:4,seconds:1},{threads:6,seconds:.95}]),4,'a small difference is noise');assert.equal(best([{threads:4,seconds:1},{threads:6,seconds:.8},{threads:8,seconds:1.4}]),6);
});
test('it measures once, remembers it, and measures again on another processor or model',async t=>{
  const p=pc(t),tuning=p.make();assert.equal(tuning.threads(),4);assert.ok(tuning.due());assert.equal(await tuning.run(),8);assert.equal(tuning.threads(),8);assert.equal(tuning.due(),false);
  const later=p.make();assert.equal(later.threads(),8);assert.equal(later.due(),false);assert.equal(later.report().measured,true);
  assert.equal(p.make({cpus:cpus(8)}).threads(),4);assert.ok(p.make({cpus:cpus(8)}).due());
  fs.writeFileSync(path.join(p.model,'model.bin'),'another model');assert.ok(p.make().due());assert.equal(p.make({cpus:cpus(4)}).due(),false);
});
test('somebody speaks: it stops at once and that does not count as a try',async t=>{
  const p=pc(t);p.hold=true;const tuning=p.make(),run=tuning.run();assert.equal(tuning.due(),false,'never two at once');assert.equal(tuning.stop(),true);assert.equal(tuning.stop(),false);assert.equal(await run,null);
  assert.equal(fs.existsSync(path.join(p.dir,'tuning.json')),false);p.hold=false;assert.equal(await tuning.run(),8);
});
test('a measurement that fails or hangs is tried three times, never forever, and changes nothing',async t=>{
  const p=pc(t,{times:{4:1}}),tuning=p.make();for(let i=0;i<3;i++){assert.ok(tuning.due());assert.equal(await tuning.run(),null);}assert.equal(tuning.due(),false);assert.equal(p.make().due(),false);assert.equal(tuning.threads(),4);
  const q=pc(t);q.hold=true;assert.equal(await q.make({limitMs:20}).run(),null);
  fs.writeFileSync(path.join(q.dir,'tuning.json'),JSON.stringify({pc:q.make().pc(),threads:99}));assert.equal(q.make().threads(),4,'a damaged file is not believed');
  fs.writeFileSync(path.join(q.dir,'tuning.json'),'{');assert.equal(q.make().threads(),4);
});
