'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {loginItem,startUpMessage,atLogin,FLAG}=require('../src/core/start-up.cjs');
const {cleanRules,addedMessage,ruleText,toldMessage,RuleWatch}=require('../src/core/rules.cjs');
const read=t=>{const a=interpretRequest(t);return a.topic==='start-up'?a.op:a.topic==='rules'&&a.rule?[a.rule.on,a.rule.at,a.rule.run||a.rule.tell,a.rule.every]:a.type;};

test('starting with Windows is asked for, stopped and questioned in everyday words',()=>{
  for(const t of ['Start with Windows','Start Talby with Windows please','open yourself when my PC starts','Launch Talby at startup','Can you start automatically when I turn on my computer?','Add Talby to my startup apps','turn on autostart','open yourself when I log in'])assert.equal(read(t),'on',t);
  for(const t of ['Don’t start with Windows','Stop opening when I turn on my computer','Never open Talby at startup','Remove Talby from startup','disable autostart'])assert.equal(read(t),'off',t);
  for(const t of ['Do you start with Windows?','Is Talby in my startup list?'])assert.equal(read(t),'ask',t);
  for(const t of ['open startup settings','start Chrome','open Windows settings','start my computer'])assert.notEqual(typeof read(t)==='string'&&['on','off','ask'].includes(read(t)),true,t);
});
test('rules about the start of the PC and about being away',()=>{
  assert.deepEqual(read('When I start my PC, open Spotify'),['start',undefined,'Open Spotify',true]);
  assert.deepEqual(read('Open Outlook every time I turn on my computer'),['start',undefined,'Open Outlook',true]);
  assert.deepEqual(read('Remind me when I start my PC to water the plants'),['start',undefined,'water the plants',true]);
  assert.deepEqual(read('Lock my PC when I’m away for 5 minutes'),['away',5,'Lock my PC',true]);
  assert.deepEqual(read('lock when I leave'),['away',10,'Lock my pc',true]);
  assert.deepEqual(read('Lock my computer after half an hour of inactivity'),['away',30,'Lock my computer',true]);
  assert.deepEqual(read('If I don’t touch my PC for an hour, turn off the screen'),['away',60,'Turn off the screen',true]);
  // Nothing that could lose work runs with nobody there.
  assert.equal(read('Shut down when I leave'),'clarify');
  // Moments that already had a meaning keep it.
  assert.equal(read('when the timer ends, turn on dark mode')[0],'timer');assert.equal(read('when I lock my PC, pause the music')[0],'lock');
});
test('both kinds are kept, read back and said plainly',()=>{
  const start={id:'a',on:'start',every:true,run:'Open Spotify'},away={id:'b',on:'away',at:10,every:true,run:'Lock my PC'};
  assert.deepEqual(cleanRules([start,away]),[start,{id:'b',on:'away',every:true,at:10,run:'Lock my PC'}]);
  assert.equal(cleanRules([{...away,at:0},{...away,at:900}]).length,0);
  assert.equal(ruleText(start),'Every time your PC starts: open Spotify');
  assert.match(addedMessage(away),/^Every time you’ve been away for 10 minutes, I’ll lock your PC\./);
  assert.match(toldMessage({on:'start',tell:'water the plants',every:true}),/water the plants/);
});
test('away acts once per absence, and again after coming back',()=>{
  const w=new RuleWatch(),r=[{id:'a',on:'away',at:10,every:true,run:'Lock my PC'}],m=60000;
  assert.deepEqual([5,10,20,400].map(x=>w.away(r,x*m).length),[0,1,0,0]);
  assert.equal(w.away(r,0).length,0);assert.equal(w.away(r,11*m).length,1);
  assert.equal(w.away([{id:'z',on:'lock'}],99*m).length,0);
});
function fakeApp({refuse=false,disabled=false}={}){
  const items=[],calls=[];
  return {items,calls,off(){disabled=true;for(const i of items)i.enabled=false;},
    getLoginItemSettings:()=>({openAtLogin:false,launchItems:items}),
    setLoginItemSettings(s){calls.push(s);if(refuse)return;const at=items.findIndex(i=>i.name===s.name);if(at>=0)items.splice(at,1);if(s.openAtLogin)items.push({name:s.name,path:s.path,args:s.args,enabled:s.enabled});}};
}
test('the start-up list is written, read back, and never claimed when Windows refused',()=>{
  const app=fakeApp(),item=loginItem(app,{exe:'C:\\Talby.exe'});
  assert.match(startUpMessage('ask',item),/^No\. Say/);
  assert.match(startUpMessage('on',item),/^From now on/);assert.deepEqual([app.calls[0].path,app.calls[0].args],['C:\\Talby.exe',[FLAG]]);
  assert.equal(startUpMessage('on',item),'I already start with Windows.');
  // Switched off in Task Manager: said, and switched on again only when asked.
  app.off();assert.match(startUpMessage('ask',item),/Task Manager/);assert.match(startUpMessage('on',item),/^From now on/);
  assert.match(startUpMessage('off',item),/^I won’t start/);assert.match(startUpMessage('off',item),/nothing to turn off/);
  assert.throws(()=>startUpMessage('on',loginItem(fakeApp({refuse:true}),{exe:'x'})),/didn’t save that/);
});
test('a start by Windows is told apart, and uninstalling clears the entry',()=>{
  assert.equal(atLogin(['Talby.exe',FLAG]),true);assert.equal(atLogin(['Talby.exe']),false);assert.equal(atLogin(undefined),false);
  const nsh=fs.readFileSync(path.join(__dirname,'..','scripts','nsis','installer.nsh'),'utf8');
  assert.match(nsh,/DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "Talby"/);
});
