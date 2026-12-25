const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const bm=require('../src/core/blender-make.cjs');
const good=JSON.stringify({name:'Case',note:'iPhone 16.',parts:[{op:'add',shape:'box',size:[75,151,10],at:[0,0,0],corner:12},{op:'cut',shape:'box',size:[72,148,9],at:[0,0,1]}]});

test('asking for something made in Blender is taken as a build',()=>{
  assert.ok(bm.wants('Open for me blender and create a one in one replica of an iPhone case'));
  assert.ok(bm.wants('model a chess pawn in Blender'));
  assert.ok(!bm.wants('open blender'));assert.ok(!bm.wants('create a folder'));
});
test('only shapes and numbers in range are accepted',()=>{
  assert.equal(bm.parseSpec(good).parts.length,2);
  for(const bad of ['nope',JSON.stringify({parts:[]}),good.replace('"add"','"cut"'),good.replace('"box"','"__import__"'),good.replace('75,151','1e9,151'),good.replace('75,151','"75",151')])assert.equal(bm.parseSpec(bad),null,bad);
});
test('the AI’s words are never run: the script is Talby’s own and the spec is data',async()=>{
  const dir=makeTempDir('bm-');let started,opened;
  const got=await bm.make({request:'make a case in blender',ask:async()=>good,dir,exe:'blender.exe',start:async(e,a)=>{started=a;}});
  assert.equal(fs.readFileSync(started[1],'utf8'),fs.readFileSync(path.join(__dirname,'../src/core/blender-build.py'),'utf8'));
  assert.deepEqual(JSON.parse(fs.readFileSync(started[3],'utf8')),bm.parseSpec(good));assert.match(got.message,/Opening Blender with “Case”/);
  const missing=await bm.make({request:'x',ask:async()=>good,dir,exe:null,web:async u=>{opened=u;}});
  assert.match(opened,/tinkercad/);assert.match(missing.message,/no browser version.*Sign in yourself.*75 × 151/s);
  assert.match((await bm.make({request:'x',ask:async()=>'?',dir,exe:'b',start:async()=>{throw new Error('no');}})).message,/measurements/);
  removeTempDir(dir);
});
test('the newest installed Blender is chosen',()=>{
  const exe=bm.findBlender({ProgramFiles:'P'},()=>true,()=>['Blender 4.2','Blender 5.1','Blender 5.0']);
  assert.match(exe,/Blender 5\.1/);
});
