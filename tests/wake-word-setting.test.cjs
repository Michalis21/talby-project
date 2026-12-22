'use strict';
// Hotkey-first listening: with the wake word off the worker still opens for
// requested captures but is started with --no-wake, so a phrase cannot start one.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');
const {VoiceService}=require('../src/core/voice.cjs');
function launch(extra){
  const launches=[];
  const service=new VoiceService({getConfig:()=>({python:'test',script:'test',language:'auto',modelCache:'test',...extra}),retryDelays:[5],spawnProcess:(exe,args)=>{launches.push(args);const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};return child;}});
  service.enable();service.dispose();return launches[0];
}
test('the worker starts with --no-wake only when the wake word is off',()=>{
  assert.ok(launch({wakeWord:false}).includes('--no-wake'));
  assert.ok(!launch({wakeWord:true}).includes('--no-wake'));
  assert.ok(!launch({}).includes('--no-wake'),'older configs keep the wake word');
});
test('the worker gates wake detection on --no-wake and keeps requested captures',()=>{
  const worker=fs.readFileSync(path.join(__dirname,'..','audio','worker.py'),'utf8');
  assert.match(worker,/add_argument\("--no-wake", action="store_true"\)/);
  // The detector hears the noise-cleaned copy of each block (wake_block); transcription keeps raw audio.
  assert.match(worker,/if not args\.no_wake and detector\.process\(wake_block, spoken > 0, now\)/);
  assert.equal((worker.match(/detector\.process\(wake_block, spoken > 0, now\)/g)||[]).length,1,'the live loop has one wake entry point');
  // The second way in: speech in the room is checked for the phrase. With the wake word off nothing said nearby may reach the speech model.
  assert.match(worker,/elif not args\.no_wake and mode not in \("candidate", "capture", "processing"\) and not verify_pending and wake_probe\.due/);
  assert.equal((worker.match(/wake_probe\.due\(/g)||[]).length,1);
});
