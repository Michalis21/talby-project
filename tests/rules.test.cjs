'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {cleanRules,pickRules,same,ruleText,addedMessage,listMessage,toldMessage,RuleWatch,MAX_RULES,PENDING_MS}=require('../src/core/rules.cjs');
const {mayRunLater}=require('../src/core/later.cjs');
const {DownloadAsk}=require('../src/core/download-ask.cjs');
const rule=text=>{const a=interpretRequest(text);return a.topic==='rules'?a.rule:null;};
const is=(text,want)=>assert.deepEqual(rule(text),want,text);
const win=(...apps)=>apps.map(app=>({app,title:'x',pid:1}));

test('one sentence makes a rule, whichever half comes first',()=>{
  is('When I open Zoom, pause the music',{on:'app-open',app:'Zoom',run:'Pause the music',every:true});
  is('Mute when Chrome opens',{on:'app-open',app:'Chrome',run:'Mute',every:true});
  is('when i close steam unmute',{on:'app-close',app:'Steam',run:'Unmute',every:true});
  is('When I open Visual Studio Code turn on dark mode',{on:'app-open',app:'VS Code',run:'Turn on dark mode',every:true});
  is('When I plug in the charger, turn off dark mode',{on:'plug',run:'Turn off dark mode',every:true});
  is('When I unplug my laptop turn the brightness down',{on:'unplug',run:'Turn the brightness down',every:true});
  is('Pause the music when I lock my PC',{on:'lock',run:'Pause the music',every:true});
  is('When I open Word, open Spotify and turn the volume to 30',{on:'app-open',app:'Microsoft Word',run:'Open Spotify and turn the volume to 30',every:true});
});
test('“when” means once for things that end once, and every time for habits',()=>{
  is('When the timer ends, play music',{on:'timer',run:'Resume the music',every:false});
  is('Every time the timer ends, play music',{on:'timer',run:'Resume the music',every:true});
  is('When the download finishes, lock my PC',{on:'download',run:'Lock my PC',every:false});
  is('Next time I open Spotify, set the volume to 40',{on:'app-open',app:'Spotify',run:'Set the volume to 40',every:false});
  is('Tell me when the battery is full',{on:'battery-full',tell:'it',every:false});
  is('Let me know when the battery drops to 15%',{on:'battery-low',at:15,tell:'it',every:false});
  is('Remind me to email Sam when I open Outlook',{on:'app-open',app:'Outlook',tell:'email Sam',every:false});
  is('Remind me when I open Outlook to email Sam',{on:'app-open',app:'Outlook',tell:'email Sam',every:false});
});
test('questions and things Talby cannot notice never become a promise',()=>{
  for(const text of ['What happens when I lock my PC?','How do I mute when I open Zoom?','When does the timer end?','When Chrome is slow what should I do?','When I get home open Netflix','If I unplug my laptop is that bad for the battery?','When did Chrome open source its code?','Is it bad when the battery is full?'])assert.equal(rule(text),null,text);
  assert.match(interpretRequest('Every time I open Netflix turn on dark mode').message,/not websites inside your browser/);
  assert.equal(interpretRequest('Tell me when my download finishes').topic,'download-watch');
});
test('nothing that can lose work runs on its own',()=>{
  for(const text of ['When the download is done, shut down','When I open Zoom close Chrome','When the timer ends, empty the recycle bin'])assert.match(interpretRequest(text).message||'',/isn’t something I do on my own|don’t close windows/,text);
  assert.equal(mayRunLater({type:'plan',steps:[{type:'media',key:'pause'},{type:'window',op:'close',app:'chrome'}]}),false);
  assert.equal(mayRunLater({type:'plan',steps:[]}),false);assert.equal(mayRunLater({type:'plan',steps:[{type:'plan',steps:[{type:'media',key:'pause'}]}]}),false);
  // What a rule keeps is read again when it runs, so every kept text must still be understood and allowed.
  for(const text of ['When the timer ends, play music','When I open Zoom, pause the music','When I open Word, open Spotify and turn the volume to 30','When I unlock my PC open Outlook'])assert.ok(mayRunLater(interpretRequest(rule(text).run)),text);
});
test('rules are listed, found and deleted by number, name or all at once',()=>{
  const a=(text)=>{const {op,which}=interpretRequest(text);return which===undefined?op:op+' '+which;};
  assert.deepEqual(['Show my rules','What rules do I have?','Delete rule 2','Stop rule number one','Stop that rule','Delete all my rules','Forget the Spotify rule'].map(a),['list','list','remove 2','remove 1','remove last','remove all','remove spotify']);
  for(const text of ['Stop the music','Cancel the timer','Delete the last note'])assert.notEqual(interpretRequest(text).topic,'rules',text);
  const rules=cleanRules([{id:'a',on:'app-open',app:'Spotify',run:'Mute',every:true},{id:'b',on:'timer',tell:'it',every:false}]);
  assert.deepEqual([1,3,0,'last','all','spotify','zoom'].map(w=>pickRules(rules,w).map(r=>r.id).join()),['a','','','b','a,b','a','']);
  assert.equal(listMessage(rules),'You have 2 rules:\n1. Every time Spotify opens: mute\n2. Once, when the timer ends: tell you\nSay “Delete rule 1” to stop one.');
  assert.match(listMessage([]),/no rules yet/);
  assert.equal(addedMessage(rules[0]),'Every time Spotify opens, I’ll mute. Say “Stop that rule” to end it.');
  assert.ok(same(rules[0],{...rules[0],id:'c'}));assert.ok(!same(rules[0],rules[1]));assert.match(ruleText({on:'lock',every:true,run:'Pause my music'}),/pause your music/);
});
test('what Talby says when it only tells',()=>{
  const say=(on,extra={})=>toldMessage({on,tell:'it',...extra});
  assert.deepEqual([say('app-open',{app:'Zoom'}),say('app-close',{app:'Zoom'}),say('timer'),say('battery-full'),say('battery-low',{at:15}),say('battery-above',{at:80}),say('unplug'),say('plug'),say('unlock'),say('online')],
    ['Zoom is open now.','Zoom is closed now.','The timer has ended.','The battery is full.','The battery is low.','The battery is at 80%.','You just unplugged the charger.','You just plugged in the charger.','You just unlocked this PC.','The internet is back.']);
  assert.equal(toldMessage({on:'app-open',app:'Outlook',tell:'email Sam'}),'You wanted a reminder: email Sam.');
});
test('an app that is already open has not opened; a second window is not a second opening',()=>{
  const w=new RuleWatch(),rules=[{id:'a',on:'app-open',app:'Chrome'},{id:'b',on:'app-close',app:'Chrome'}],ids=(...apps)=>w.apps(rules,win(...apps)).map(r=>r.id).join();
  assert.deepEqual([ids('chrome'),ids('chrome','chrome'),ids('notepad'),ids(),ids('chrome.exe'),ids('Chrome')],['','','b','','a','']);
  // A rule added later learns first.
  const more=[...rules,{id:'c',on:'app-open',app:'Zoom'}];assert.deepEqual(w.apps(more,win('chrome','zoom')),[]);w.apps(more,win('chrome'));assert.deepEqual(w.apps(more,win('chrome','zoom')).map(r=>r.id),['c']);
});
test('the battery, the cable and the connection fire once per change',()=>{
  const w=new RuleWatch(),low=[{id:'l',on:'battery-low',at:20}],full=[{id:'f',on:'battery-full'}],n=(rules,b)=>w.level(rules,b).length;
  assert.deepEqual([21,20,19,22,20,30,20].map(percent=>n(low,{percent})),[0,1,0,0,0,0,1],'hovering around 20% is one time');
  assert.equal(n(low,{percent:10,charging:true}),0);assert.deepEqual([100,100,97,90,100].map(percent=>n(full,{percent,pluggedIn:true})),[1,0,0,0,1]);assert.equal(n(full,null),0);assert.equal(n(full,{present:false,percent:100}),0);
  const c=[{id:'u',on:'unplug'},{id:'p',on:'plug'}];w.power=false;assert.deepEqual([true,true,false].map(b=>w.cable(c,b).map(r=>r.id).join()),['u','','p']);
  const o=[{id:'o',on:'online'}];assert.deepEqual([true,false,false,true,true].map(b=>w.connection(o,b).length),[0,0,0,1,0]);
});
test('rules wait while Talby is busy, one at a time, and not past the moment',()=>{
  let now=0;const w=new RuleWatch({now:()=>now}),a={id:'a'},b={id:'b'};w.queue([a,b,a]);assert.equal(w.waiting.length,2);assert.equal(w.next(),a);now=PENDING_MS+1;assert.equal(w.next(),null);
});
test('saved rules are checked when Talby starts',()=>{
  const ok={id:'a',on:'app-open',app:'VS Code',run:'Mute',every:true};
  assert.deepEqual(cleanRules([ok]),[ok]);assert.deepEqual(cleanRules('x'),[]);
  for(const bad of [null,{...ok,id:'../x'},{...ok,on:'x'},{...ok,app:'Nonsense App'},{...ok,run:''},{...ok,tell:'it'},{...ok,run:'x'.repeat(101)},{...ok,every:'yes'},{id:'a',on:'battery-low',at:500,tell:'it',every:false}])assert.deepEqual(cleanRules([bad]),[],JSON.stringify(bad));
  assert.equal(cleanRules(Array(50).fill(ok)).length,MAX_RULES);
  // Every app name a rule can hold survives being saved.
  for(const app of Object.keys(require('../src/core/window-control.cjs').KNOWN).filter(n=>/^[a-z ]+$/.test(n))){const r=rule(`When I open ${app} mute`);assert.equal(cleanRules([{id:'a',...r}]).length,1,app);}
});
test('a rule about the next download is not satisfied by one that has just finished',async()=>{
  const files=[{name:'done.zip',size:5,mtime:Date.now()}],make=()=>new DownloadAsk({list:async()=>files,setTimer:()=>1,clearTimer:()=>{},wait:async()=>{}});
  const plain=make();await plain.start();assert.equal(plain.active,null);
  const next=make();await next.start({next:true});assert.ok(next.active);
});
