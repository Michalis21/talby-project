'use strict';
// Plain computer commands that used to fall through to the slower AI path.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,actionReview,actionContract}=require('../src/core/action-registry.cjs');
const {powerArgs,powerMessage,validateEverydayStep}=require('../src/core/everyday-extras.cjs');
const {runClipboardAction}=require('../src/core/clipboard-tools.cjs');
const {parseProposal}=require('../src/core/agent-plan.cjs');

test('everyday phrasings become instant actions',()=>{
  const cases={
    'google cats':{type:'search',query:'cats'},'wake me up in an hour':{type:'timer',seconds:3600,label:'wake up'},'new document in word':{type:'app',target:'word'},
    'new spreadsheet':{type:'app',target:'excel'},'show my desktop':{type:'show-desktop'},'turn on dark mode':{type:'system',control:'dark-mode',state:'on'},
    'do not disturb':{type:'system',control:'settings',page:'notifications'},'open the recycle bin':{type:'recycle-bin',op:'open'},'empty the recycle bin':{type:'recycle-bin',op:'empty'},
    'shut down in 30 minutes':{type:'power',op:'shutdown',delay:1800},'restart the computer':{type:'power',op:'restart',delay:0},'put the computer to sleep':{type:'power',op:'sleep'},
    'cancel the shutdown':{type:'power',op:'cancel'},'open youtube and search lofi':{type:'search',query:'lofi',site:'youtube'},'ανέβασε την ένταση':{type:'system',control:'volume-up'},
    'open my email':{type:'start-app',name:'email'},'check my calendar':{type:'calendar',op:'list',span:'today'},'spotify':{type:'app',target:'spotify'},
    'good morning':{type:'briefing'},'clear the clipboard':{type:'clipboard',op:'clear'},'Κλείσε τον υπολογιστή σε 30 λεπτά':{type:'power',op:'shutdown',delay:1800},
  };
  for(const [text,want] of Object.entries(cases))assert.deepEqual(interpretRequest(text),want,text);
});
test('words that only sound like commands stay conversation',()=>{
  for(const text of ['sleep','turn off','google it','hello','thanks','go to sleep','put on my coat','google is a search engine','shut down in a bit'])
    assert.ok(['ai','clarify','blocked'].includes(interpretRequest(text).type),text+' → '+JSON.stringify(interpretRequest(text)));
});
test('power never rides along in a plan or an AI proposal, and always asks first in the contract',()=>{
  for(const text of ['shut down the computer and open spotify','open spotify and restart the computer'])assert.equal(interpretRequest(text).type,'blocked',text);
  assert.equal(parseProposal({steps:[{type:'power',op:'shutdown',delay:0}]}),null);
  assert.equal(actionContract('power').risk,'high');
  assert.throws(()=>validateAction({type:'power',op:'shutdown'}));assert.throws(()=>validateAction({type:'power',op:'shutdown',delay:-1}));assert.throws(()=>validateAction({type:'power',op:'format'}));
  assert.match(actionReview({type:'power',op:'restart',delay:0}).reversibility,/save open work/);
});
test('shutdown.exe arguments never force apps closed, and messages say how to cancel',()=>{
  assert.deepEqual(powerArgs({type:'power',op:'shutdown',delay:1800}),['/s','/t','1800']);assert.deepEqual(powerArgs({type:'power',op:'restart',delay:0}),['/r','/t','15']);assert.deepEqual(powerArgs({type:'power',op:'cancel'}),['/a']);
  for(const op of ['shutdown','restart'])assert.ok(!powerArgs({type:'power',op,delay:5}).includes('/f'));
  assert.match(powerMessage({type:'power',op:'shutdown',delay:5400}),/1 hour 30 minutes.*Cancel the shutdown/);
  assert.equal(validateEverydayStep({type:'timer'}),null);
});
test('clearing the clipboard is read back, keeps the text for undo, and says when it was already empty',async()=>{
  let text='secret',image=false,cleared=0;const clipboard={readText:()=>text,writeText:t=>{text=t;},clear:()=>{text='';image=false;cleared++;},readImage:()=>({isEmpty:()=>!image,getSize:()=>({width:1,height:1})})};
  const state={};
  const result=await runClipboardAction({type:'clipboard',op:'clear'},{clipboard,state});
  assert.equal(text,'');assert.equal(state.undo,'secret');assert.deepEqual(result.evidence,{state:'verified',method:'clipboard-read-back'});
  const again=await runClipboardAction({type:'clipboard',op:'clear'},{clipboard,state});assert.equal(again.evidence.state,'unchanged');assert.equal(cleared,1);
  await runClipboardAction({type:'clipboard',op:'undo'},{clipboard,state});assert.equal(text,'secret');
  const stuck={...clipboard,clear:()=>{}};text='x';await assert.rejects(runClipboardAction({type:'clipboard',op:'clear'},{clipboard:stuck,state:{}}),/did not clear/);
});
test('the music player is asked once, then remembered; naming a player switches it',()=>{
  const {rememberPlayer}=require('../src/core/player-followup.cjs');
  const ask=interpretRequest('play drake');assert.equal(ask.clarification.kind,'player');
  assert.deepEqual(rememberPlayer({text:'play drake',intent:ask,preferred:null}),{intent:ask,preferred:null,note:''});
  const answered=rememberPlayer({text:'Spotify',intent:{type:'spotify-media',action:'play'},answeredPlayer:true,preferred:null});assert.equal(answered.preferred,'spotify');
  const next=rememberPlayer({text:'play drake',intent:ask,preferred:'spotify'});
  assert.deepEqual(next.intent,{type:'spotify-find',query:'drake',play:true});assert.match(next.note,/Using Spotify, like last time\. Say “on YouTube” to switch/);
  const switched=rememberPlayer({text:'play drake on youtube',intent:interpretRequest('play drake on youtube'),preferred:'spotify'});assert.equal(switched.preferred,'youtube');
  assert.equal(rememberPlayer({text:'what is on spotify today',intent:{type:'ai'},preferred:'youtube'}).preferred,'youtube');
});
test('“Shut down” now gets a 15-second grace instead of a dialog, and “Stop” inside it cancels (silent confirm)',()=>{
  const {graceCancel}=require('../src/core/everyday-extras.cjs');
  assert.deepEqual(powerArgs({type:'power',op:'shutdown',delay:0}),['/s','/t','15']);
  assert.match(powerMessage({type:'power',op:'shutdown',delay:0}),/^The computer will shut down in 15 seconds\. Say “Stop” to keep working\./);
  const at=1e6;assert.deepEqual(graceCancel('Stop!',{at},at+8000),{type:'power',op:'cancel'});assert.deepEqual(graceCancel('wait',{at},at+3000),{type:'power',op:'cancel'});
  assert.equal(graceCancel('Stop',{at},at+60000),null);assert.equal(graceCancel('Stop',null,at),null);assert.equal(graceCancel('Stop the music',{at},at+1000),null);
});
