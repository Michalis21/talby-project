'use strict';
// Write mode, hold to talk, and dictionary hints for the recognizer.
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');
const {writeIntent,plainWriting,MAX_TYPED}=require('../src/core/write-mode.cjs');
const {watchHold,shortcutKey}=require('../src/core/hold-to-talk.cjs');
const {VoiceService}=require('../src/core/voice.cjs');
const {DictationSession}=require('../src/core/dictation.cjs');

test('a spoken description becomes one plain-text AI writing request',()=>{
  const intent=writeIntent('  a polite reply saying   I will be late ');
  assert.equal(intent.type,'ai');assert.equal(intent.fromWrite,true);
  assert.match(intent.text,/Description: a polite reply saying I will be late$/);
  assert.match(intent.text,/no Markdown/);
  // Write requests never carry the markers that unlock files, documents or deliverables.
  for(const key of ['fromDeliverable','fromDocument','fromClipboard','deliver','steps'])assert.equal(key in intent,false);
  assert.throws(()=>writeIntent('   '),/Say what you want/);
  assert.equal(writeIntent('x'.repeat(5000)).text.endsWith('x'.repeat(1000)),true);
  assert.ok(writeIntent('x'.repeat(5000)).text.length<1600);
});

test('the AI answer is typed as plain text',()=>{
  assert.equal(plainWriting('**Hi Anna,**\n\nI’ll be about *10 minutes* late.\n\n\n\nBest,\nMike'),'Hi Anna,\n\nI’ll be about 10 minutes late.\n\nBest,\nMike');
  assert.equal(plainWriting('# Subject\n* first\n+ second\n> quoted `code`'),'Subject\n- first\n- second\nquoted code');
  assert.equal(plainWriting('"Running late, sorry!"'),'Running late, sorry!');
  assert.equal(plainWriting('“Ok” and “fine”'),'“Ok” and “fine”');
  assert.equal(plainWriting('```\nplain\n```'),'plain');
  assert.equal(plainWriting('2 * 3 * 4 = 24'),'2 * 3 * 4 = 24');
  assert.equal(plainWriting(null),'');assert.equal(plainWriting('\u0007 '),'');
  const long=plainWriting(('A sentence that goes on. ').repeat(400));
  assert.ok(long.length<=MAX_TYPED);assert.ok(long.endsWith('.'));
});

test('dictation sessions remember whether they dictate or write',()=>{
  const s=new DictationSession(),target={handle:'1A',pid:7,app:'Notepad'};
  assert.equal(s.begin({target}).mode,'dictate');s.cancel();
  assert.equal(s.begin({target,mode:'write'}).mode,'write');s.cancel();
  assert.throws(()=>s.begin({target,mode:'run'}),/dictate or write/);
  assert.throws(()=>s.begin({mode:'write'}),/Write shortcut/);
});

function host(results){const calls=[];return {calls,available:true,call:async(packet,options)=>{calls.push({packet,options});const next=results.shift();if(next instanceof Error)throw next;return next;}};}

test('shortcut letters map to key codes; other keys are not watched',()=>{
  assert.equal(shortcutKey('CommandOrControl+Shift+D'),0x44);assert.equal(shortcutKey('CommandOrControl+Alt+Shift+W'),0x57);
  assert.equal(shortcutKey('CommandOrControl+Shift+Space'),null);assert.equal(shortcutKey(null),null);
});

test('a quick tap keeps tap-to-talk',async()=>{
  const h=host([{released:true,heldMs:80}]);let held=0,released=0;
  assert.equal(await watchHold({host:h,key:0x44,isCurrent:()=>true,onHold:()=>{held++;},onRelease:()=>{released++;}}),'tap');
  assert.deepEqual(h.calls[0].packet,{action:'key-wait',key:0x44,timeoutMs:600});assert.equal(held+released,0);
});

test('holding the shortcut holds the capture and letting go finishes it',async()=>{
  const h=host([{released:false,heldMs:600},{released:true,heldMs:4200}]);const order=[];
  assert.equal(await watchHold({host:h,key:0x45,isCurrent:()=>true,onHold:()=>{order.push('hold');},onRelease:()=>order.push('stop')}),'hold');
  assert.deepEqual(order,['hold','stop']);assert.equal(h.calls[1].packet.timeoutMs,150000);
});

test('hold does nothing for a capture that is not recording, and helper errors leave tap behaviour',async()=>{
  const order=[];
  assert.equal(await watchHold({host:host([{released:false}]),key:0x44,isCurrent:()=>false,onHold:()=>order.push('hold'),onRelease:()=>order.push('stop')}),'tap');
  assert.equal(await watchHold({host:host([{released:false}]),key:0x44,isCurrent:()=>true,onHold:()=>false,onRelease:()=>order.push('stop')}),'tap');
  let current=true;const finishedElsewhere=host([{released:false},{released:true}]);finishedElsewhere.call=(orig=>async(...a)=>{const r=await orig(...a);if(finishedElsewhere.calls.length===2)current=false;return r;})(finishedElsewhere.call);
  assert.equal(await watchHold({host:finishedElsewhere,key:0x44,isCurrent:()=>current,onHold:()=>true,onRelease:()=>order.push('stop')}),'hold');
  assert.deepEqual(order,[]);
  await assert.rejects(watchHold({host:host([new Error('Unsupported system action.')]),key:0x44,isCurrent:()=>true,onHold:()=>true,onRelease:()=>{}}));
  assert.equal(await watchHold({host:{available:false},key:0x44,isCurrent:()=>true,onHold:()=>true,onRelease:()=>{}}),'unavailable');
});

function voiceSetup(){const children=[];const service=new VoiceService({getConfig:()=>({python:'test',script:'test',language:'auto',modelCache:'test'}),retryDelays:[5,10],spawnProcess:(cmd,args)=>{const child=new EventEmitter();child.args=args;child.stdin=new PassThrough();child.written='';child.stdin.on('data',d=>{child.written+=d;});child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',1));};children.push(child);return child;}});return {service,children};}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('dictionary words reach the recognizer over stdin, never the command line',async t=>{
  const {service,children}=voiceSetup();t.after(()=>service.dispose());
  service.setHints(['Alevizos','Talby',42,'x'.repeat(61)]);service.enable();await wait(10);
  const first=children[0];
  assert.equal(first.args.join(' ').includes('Alevizos'),false);
  assert.deepEqual(first.written.trim().split('\n').map(l=>JSON.parse(l)),[{type:'hotwords',words:['Alevizos','Talby']}]);
  service.setHints(['Kostas']);await wait(10);
  assert.deepEqual(JSON.parse(first.written.trim().split('\n').at(-1)),{type:'hotwords',words:['Kostas']});
  // A restarted worker gets the current words again.
  first.emit('exit',1);await wait(30);
  assert.ok(children.length>=2);assert.deepEqual(JSON.parse(children.at(-1).written.trim().split('\n')[0]),{type:'hotwords',words:['Kostas']});
});

test('no dictionary means no hint packet',async t=>{
  const {service,children}=voiceSetup();t.after(()=>service.dispose());
  service.setHints([]);service.enable();await wait(10);assert.equal(children[0].written,'');
});
