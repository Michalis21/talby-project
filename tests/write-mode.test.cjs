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

test('rewrite requests are told apart from new writing',()=>{
  const {rewriteRequest}=require('../src/core/write-mode.cjs');
  for(const phrase of ['Make this more polite','Rewrite only the highlighted paragraph.','fix the grammar','Fix the typos','Translate it to Greek','Shorten it','make it more formal','improve this paragraph','make the selected text shorter','proofread this','Can you rephrase this','Summarise this paragraph','change the tone to friendly'])
    assert.equal(rewriteRequest(phrase),true,phrase);
  // New writing, including a reply *to* the selection, must never be typed over the person's text.
  for(const phrase of ['a polite reply saying I will be late','Write an email to Anna','write a reply to this','reply to this message saying yes','a short thank you note','list three ideas for dinner','','   ',null,'x'.repeat(1200)])
    assert.equal(rewriteRequest(phrase),false,String(phrase).slice(0,40));
});

test('a rewrite request carries the selection as data and keeps its language',()=>{
  const {MAX_SELECTION}=require('../src/core/write-mode.cjs');
  const intent=writeIntent('fix the typos',{selection:'Helo Anna,\r\nI wil be late.'});
  assert.equal(intent.type,'ai');assert.equal(intent.fromWrite,true);assert.equal(intent.rewrite,true);
  assert.match(intent.text,/Instruction: fix the typos\n\nSelected text:\n<<<\nHelo Anna,\nI wil be late.\n>>>$/);
  assert.match(intent.text,/Keep the language of the selected text unless the instruction asks for a translation/);
  assert.match(intent.text,/only asks for corrections, change nothing else/);
  for(const key of ['fromDeliverable','fromDocument','fromClipboard','deliver','steps'])assert.equal(key in intent,false);
  assert.ok(writeIntent('shorten',{selection:'y'.repeat(9000)}).text.includes('y'.repeat(MAX_SELECTION)+'\n>>>'));
  assert.ok(!writeIntent('shorten',{selection:'y'.repeat(9000)}).text.includes('y'.repeat(MAX_SELECTION+1)));
  // An empty selection falls back to new writing.
  assert.equal(writeIntent('a polite reply',{selection:'  '}).rewrite,undefined);
});

test('the rewrite result names the app, the word change and how to undo',()=>{
  const {describeRewrite}=require('../src/core/write-mode.cjs');
  assert.equal(describeRewrite({original:'one two three',text:'one two',target:{app:'WINWORD'}}),'Rewrote your selection in Microsoft Word (3 → 2 words). Ctrl+Z there undoes it.');
  assert.equal(describeRewrite({original:'one',text:'two',target:{app:'notepad'}}),'Rewrote your selection in Notepad (1 word). Ctrl+Z there undoes it.');
  assert.match(describeRewrite({original:'a',text:'b',target:null}),/in the active app/);
});

test('rewrite in place reads the selection safely and never from terminals or password fields',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const host=fs.readFileSync(path.join(__dirname,'../desktop/native-host/TalbySystemHost.cs'),'utf8');
  const copy=host.slice(host.indexOf('static object CopySelection'),host.indexOf('// ---- Windows of running apps'));
  assert.match(copy,/fg!=hwnd\|\|\(int\)now!=pid/);assert.match(copy,/Blocked\.Contains\(app\)\|\|pid==talby/);
  assert.match(copy,/Consoles\.Contains\(app\)/);assert.match(copy,/FocusedIsPassword\(\)==true/);assert.match(copy,/ModifiersHeld\(\)/);
  // The checks run before any key is pressed.
  assert.ok(copy.indexOf('FocusedIsPassword')<copy.indexOf('SideEffectStarted=true'));
  for(const app of ['WindowsTerminal','cmd','powershell','pwsh','wsl','putty'])assert.match(host,new RegExp('"'+app+'"'));
  assert.match(host,/"copy-selection"[,}]/);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  const borrow=main.slice(main.indexOf('async function copySelection'),main.indexOf('async function deliverWriting'));
  // The clipboard is always put back and clipboard history is paused while Talby borrows it.
  assert.match(borrow,/clipHistory\.pause\(\);\s*try\{/);assert.match(borrow,/clip\.save\(\)/);assert.match(borrow,/\}finally\{[\s\S]*clip\.restore\(saved\)[\s\S]*clipHistory\.resume\(\);/);
  const rewrite=main.slice(main.indexOf('async function deliverRewrite'),main.indexOf('function audioEvent'));
  assert.match(rewrite,/Select the text you want changed first/);assert.match(rewrite,/MAX_SELECTION/);assert.match(rewrite,/Nothing was changed/);
  assert.match(rewrite,/text===original\.trim\(\)/);
});

test('saving and forgetting a writing style are recognised, and nothing else is',()=>{
  const {styleRequest}=require('../src/core/write-mode.cjs');
  for(const phrase of ['Save this as my preferred writing style.','save this as my writing style','Remember this as my style','learn my writing style from this','Learn how I write from this'])assert.equal(styleRequest(phrase),'save',phrase);
  for(const phrase of ['Forget my writing style','delete my saved writing style.'])assert.equal(styleRequest(phrase),'forget',phrase);
  for(const phrase of ['save this','Make this more polite','write in my style a reply to Anna','',null])assert.equal(styleRequest(phrase),null,String(phrase));
});

test('a style is learned from a sample without keeping it, and shapes later writing',()=>{
  const {styleIntent,normalizeStyle}=require('../src/core/write-mode.cjs');
  const intent=styleIntent('Hi team,\r\nQuick one: the launch moves to Friday. Cheers, Mike');
  assert.equal(intent.type,'ai');assert.equal(intent.fromWrite,true);assert.equal(intent.styleSample,true);
  assert.match(intent.text,/at most 60 words/);assert.match(intent.text,/do not mention any names, places, numbers or facts/);
  assert.match(intent.text,/<<<\nHi team,\nQuick one/);
  assert.equal(normalizeStyle('**Style:** Warm, brief sentences; signs off with “Cheers”.'),'Warm, brief sentences; signs off with “Cheers”.');
  assert.equal(normalizeStyle(null),'');assert.ok(normalizeStyle('A short sentence. '.repeat(60)).length<=400);
  const style='Warm and brief, British spelling, signs off with Cheers.';
  assert.match(writeIntent('a reply saying yes',{style}).text,/write the way they do: Warm and brief/);
  assert.match(writeIntent('make this friendlier',{selection:'Ok.',style}).text,/write the way they do/);
  // Corrections never restyle the person's text.
  assert.doesNotMatch(writeIntent('fix the typos',{selection:'helo',style}).text,/write the way they do/);
  assert.doesNotMatch(writeIntent('a reply saying yes').text,/write the way they do/);
});

test('the style is stored as a short description only and can be forgotten',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  const saveStyle=main.slice(main.indexOf('async function saveWritingStyle'),main.indexOf('function forgetWritingStyle'));
  assert.match(saveStyle,/writingStyle:\{text,words,at:Date\.now\(\)\}/);assert.doesNotMatch(saveStyle,/writingStyle:\{[^}]*sample/);
  assert.match(saveStyle,/MIN_STYLE_WORDS/);assert.match(saveStyle,/db\.settings=previous/);
  assert.match(main,/if\(style==='forget'\)return forgetWritingStyle\(\);/);assert.match(main,/value\.action==='forget-style'/);
});

test('asking to review a draft first is recognised and the review words are removed',()=>{
  const {reviewRequest}=require('../src/core/write-mode.cjs');
  assert.deepEqual(reviewRequest('Prepare this reply, let me review it, and then ask me before sending.'),{request:'Write this reply.'});
  assert.deepEqual(reviewRequest('Write a reply saying I will be late but let me check it first'),{request:'Write a reply saying I will be late'});
  assert.deepEqual(reviewRequest('Draft an email to Anna about the meeting, show it to me first'),{request:'Draft an email to Anna about the meeting'});
  assert.deepEqual(reviewRequest('Write a thank you note for my approval'),{request:'Write a thank you note'});
  assert.deepEqual(reviewRequest("Write a message saying hi, don't type it yet"),{request:'Write a message saying hi'});
  for(const t of ['Write a reply saying I will be late','Write a review of the movie','Let me review it','',null])assert.equal(reviewRequest(t),null,String(t));
});

test('the main box saves a writing style from what was copied, not as a snippet',()=>{
  const {styleRequest,styleLine}=require('../src/core/write-mode.cjs');const {parseIntent}=require('../src/core/intent.cjs');
  for(const phrase of ['Save what I copied as my writing style.','Save the copied text as my preferred writing style','Learn my style from what I copied','Save this as my preferred writing style.'])
    {assert.equal(styleRequest(phrase),'save',phrase);assert.deepEqual(parseIntent(phrase),{type:'style-save'},phrase);}
  assert.equal(parseIntent('Save this as a snippet called greeting').type,'snippet');
  assert.equal(parseIntent('Forget my writing style').topic,'forget-style');
  assert.match(styleLine('Short, warm sentences.'),/write the way they do: Short, warm sentences\.$/);
  assert.equal(styleLine(''),'');
});
