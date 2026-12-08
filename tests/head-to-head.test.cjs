'use strict';
// Gaps found by the Round 3 head-to-head task set (docs/release/COMPETITIVE_BENCHMARK.md):
// everyday requests competitors advertise that Talby sent to the AI or refused.
const test=require('node:test'),assert=require('node:assert/strict');
const {previewRoute}=require('../src/core/request-routing.cjs');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const {runSpeech,parseSpeechCommand}=require('../src/core/speech-output.cjs');
const route=t=>previewRoute(t,{messages:[],now:200000});

test('spoken "percent" is answered instantly like "%"',()=>{
  assert.equal(quickAnswer('What is 15 percent of 240').result,'15% of 240 is 36.');
  assert.equal(quickAnswer('what is 20 per cent of 80').result,'20% of 80 is 16.');
  assert.equal(route('What is 15 percent of 240').type,'calculation');
});
test('Wi-Fi and Bluetooth connection requests open the right page',()=>{
  assert.deepEqual(route('Connect to wifi'),{route:'local',type:'system',control:'wifi-settings'});
  assert.equal(route('Connect my laptop to a new wifi network').control,'wifi-settings');
  assert.equal(route('Pair with bluetooth headphones').control,'bluetooth-settings');
  assert.equal(route('Show available wifi networks').control,'wifi-settings');
});
test('Do not disturb with on/off and text size open Windows Settings',()=>{
  for(const t of ['Do not disturb on','Turn do not disturb off','Mute all notifications','Focus mode on'])assert.equal(route(t).page,'notifications',t);
  for(const t of ['Make the text bigger','Increase the font size','Bigger text','Make the text on my screen easier to read'])assert.equal(route(t).page,'text-size',t);
});
test('closing every window asks for something narrower instead of guessing',()=>{
  for(const t of ['Close all windows','Close everything','Quit all apps'])assert.equal(route(t).route,'clarification',t);
  assert.equal(route('Minimize all windows').type,'show-desktop');
  assert.equal(route('Close Chrome').route,'local');
});
test('"read the selected text" reads the selection, not the last answer',async()=>{
  for(const t of ['Read my selected text aloud','Read the highlighted paragraph','Read my selection','read what I highlighted'])assert.deepEqual(parseSpeechCommand(t),{type:'speak',op:'selection'},t);
  assert.equal(parseSpeechCommand('Read that aloud').op,'read');
  const spoken=[];const engine={voices:async()=>[{name:'Microsoft Aria',lang:'en-US'}],speak:async o=>{spoken.push(o.text);return {started:true};}};
  const r=await runSpeech({type:'speak',op:'selection'},{engine,lastAnswer:'old answer',readSelection:async()=>'The quick brown fox.'});
  assert.deepEqual(spoken,['The quick brown fox.']);assert.match(r.message,/your selection \(4 words\)/);
  await assert.rejects(runSpeech({type:'speak',op:'selection'},{engine,readSelection:async()=>''}),/Nothing is selected/);
  await assert.rejects(runSpeech({type:'speak',op:'selection'},{engine}),/64-bit Windows/);
});
test('"copy that" puts the last answer on the clipboard and can be undone',async()=>{
  const {runClipboardAction}=require('../src/core/clipboard-tools.cjs');
  for(const t of ['Copy that','Copy your answer','Copy the last answer to the clipboard'])assert.deepEqual(route(t),{route:'local',type:'clipboard',op:'copy-answer'},t);
  assert.equal(route('Copy the file report.pdf to Documents').type,'files');
  let board='before';const clipboard={readText:async()=>board,writeText:async t=>{board=t;}},state={};
  const r=await runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:'Paris is the capital of France.'});
  assert.equal(board,'Paris is the capital of France.');assert.match(r.message,/6 words/);assert.equal(state.undo,'before');
  const again=await runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:'Paris is the capital of France.'});assert.equal(again.evidence.state,'unchanged');
  await assert.rejects(runClipboardAction({type:'clipboard',op:'copy-answer'},{clipboard,state,lastAnswer:''}),/no answer to copy/);
});
test('a list request always comes back as a list, even from a small model',()=>{
  const {ensureBullets,clipboardPrompt}=require('../src/core/clipboard-tools.cjs');
  assert.equal(ensureBullets('- Team notes. Anna will send the slides by Friday. Ben books the room.'),'- Team notes.\n- Anna will send the slides by Friday.\n- Ben books the room.');
  assert.equal(ensureBullets('- One\n- Two'),'- One\n- Two');
  assert.equal(ensureBullets('Just one point'),'Just one point');
  assert.equal(clipboardPrompt({task:'bullets'},'Hello there. Bye.').listShape,'bullets');
});
