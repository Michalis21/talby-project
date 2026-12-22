'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const route=t=>interpretRequest(t,{messages:[]});
const same=(list,want)=>{for(const t of list){const got=route(t);for(const [k,v] of Object.entries(want))assert.equal(got?.[k],v,`${t} → ${JSON.stringify(got)}`);}};
test('hiding a highlight clears it and never minimizes a window',()=>{
  same(['hide the highlight','clear the highlight','stop highlighting','turn off the highlight','hide the circle','stop pointing'],{type:'numbers',op:'hide'});
  same(['hide Chrome'],{type:'window',op:'minimize'});
});
test('spoken numbers click the numbered control',()=>{
  same(['click number four','click four','tap number 4'],{type:'numbers',op:'click',number:4});
  same(['click number twenty one'],{type:'numbers',op:'click',number:21});
  same(['click save'],{type:'click',name:'save'});
});
test('zoom can be repeated and a closed tab comes back',()=>{
  same(['zoom in twice'],{type:'keys',combo:'ctrl+plus',repeat:2});
  same(['zoom out three times','zoom out 3 times'],{type:'keys',combo:'ctrl+minus',repeat:3});
  assert.equal(route('zoom in 99 times').type,'clarify');
  same(['reopen the tab I just closed','bring back the tab I closed','undo close tab'],{type:'keys',combo:'ctrl+shift+t'});
});
test('guide steps are not music and lessons start from everyday words',()=>{
  same(['next step','go to the next step'],{type:'numbers',op:'advance'});
  same(['previous step','go back a step'],{type:'numbers',op:'previous'});
  same(['guide me through saving as PDF','show me how to save as a pdf'],{type:'numbers',op:'guide',query:'file to save as'});
  same(['walk me through this window'],{type:'numbers',op:'tour'});
  assert.equal(route('next song').type,'media');
});
test('getting to a named control points at it instead of opening Maps',()=>{
  same(['how do I get to the export menu','how do I open the export menu'],{type:'numbers',op:'find',query:'export'});
  assert.equal(route('how do I get to the airport').site,'directions');
  assert.notEqual(route('how do I open the start menu').type,'numbers');
});
test('this window, these numbers and saving are answered here',()=>{
  same(['what app is this','what window is this'],{type:'help',topic:'screen-ask'});
  same(['translate this window to Greek'],{type:'help',topic:'screen-ask'});
  same(['add up these numbers',"what's the total here"],{type:'help',topic:'screen-math',op:'sum'});
  same(['did it save','did that save'],{type:'help',topic:'receipts',op:'worked'});
  same(['drag this window to the left'],{type:'desktop-position',position:'left'});
});
test('nearby requests keep their own meaning',()=>{
  const {parseScreenControl}=require('../src/core/screen-control.cjs');
  for(const t of ['click one drive','press seven','press enter','hide the taskbar','stop the music','zoom in','next','how do I open the front door','highlight the save button','click the second link','remove the highlight from this text','what is the total population of Greece','did it rain'])assert.equal(parseScreenControl(t),null,t);
  const {spokenNumber}=require('../src/core/screen-control.cjs');
  assert.deepEqual(['0','7','twelve','twenty','twenty-one','twenty twelve','ninety nine','many'].map(spokenNumber),[null,7,12,20,21,null,99,null]);
});
test('the other window is the one behind, not an app called “other window”',async()=>{
  same(['switch to the other window','go back to the previous window','switch to my last window','switch back','go back to what I was doing'],{type:'window',op:'focus',app:'previous window'});
  same(['go back'],{type:'keys',combo:'alt+left'});
  same(['switch to Chrome'],{type:'window',op:'focus',app:'chrome'});
  const {runWindowAction,previousWindow}=require('../src/core/window-control.cjs');
  const w=(app,pid,minimized=false)=>({handle:'A'+pid,pid,app,title:app,...(minimized?{width:160,height:28}:{width:900,height:700})});
  const list=[w('winword',1),w('slack',2,true),w('chrome',3),w('notepad',4)];
  assert.equal(previousWindow(list,99).app,'chrome','minimized windows are skipped');
  assert.equal(previousWindow([w('talby',99),...list],99).app,'winword','from Talby, it is the window you came from');
  assert.equal(previousWindow([w('talby',50),...list.slice(0,1)],50).app,'winword');
  assert.equal(previousWindow([w('winword',1)],99),null);
  const calls=[],host={call:async r=>{calls.push(r);return r.action==='apps'?{windows:list}:{verified:true};}};
  assert.equal((await runWindowAction({type:'window',op:'focus',app:'previous window'},{host,talbyPid:99})).message,'Switched to Chrome.');
  assert.deepEqual(calls[1].target,{handle:'A3',pid:3});
  await assert.rejects(runWindowAction({type:'window',op:'focus',app:'previous window'},{host:{call:async()=>({windows:[]})},talbyPid:99}),/no other open window/);
});
test('small everyday additions keep to tools that exist',()=>{
  same(['undo twice','undo two times'],{type:'undo',count:2});
  same(['highlight the word refund'],{type:'numbers',op:'find',query:'refund'});
  same(['go to the end of the document','scroll to the end of the page'],{type:'keys',combo:'ctrl+end'});
  same(['keep scrolling'],{type:'keys',scroll:'down'});
  same(['copy the link to this page'],{type:'plan'});
  same(['what would happen if I said open notepad and close chrome'],{type:'help',topic:'rehearse'});
});
test('a yes-or-no question looks for the thing, not for the word “there”',()=>{
  const needle=t=>route(t).needle;
  assert.equal(needle('is there a discount code on my screen'),'discount code');
  assert.equal(needle('are there any refunds on this page'),'refunds');
  assert.equal(needle('is there an invoice number in this window'),'invoice number');
  assert.equal(needle('is the word total on my screen'),'total');
  assert.equal(route('is there a phone number on this page').what,'phone');
  const {look}=require('../src/core/screen-has.cjs');
  assert.equal(look(route('is there a discount code on my screen'),'Your discount code: SAVE').found,true);
});
test('slides, videos, popups and links',()=>{
  same(['next slide','go to the next slide'],{type:'keys',combo:'page down'});
  same(['previous slide','go back a slide'],{type:'keys',combo:'page up'});
  same(['pause this video'],{type:'media',key:'pause'});
  same(['close this popup','close the dialog','dismiss this pop-up'],{type:'keys',combo:'escape'});
  same(['open the second link'],{type:'click',name:'link',pick:2});
  same(['how do I print this'],{type:'numbers',op:'guide',query:'file to print'});
  same(['close Chrome'],{type:'window',op:'close'});
});
test('everyday words for buttons, menus and pages reach the tool that does them (CAT-A325)',()=>{
  same(['hit send'],{type:'click',name:'send'});same(['hit the save button'],{type:'click',name:'save'});
  same(['click the X'],{type:'click',name:'close'});same(['can you click on settings for me'],{type:'click',name:'settings'});
  same(['open the file menu'],{type:'click',name:'file'});
  same(['reopen that tab','bring back my last tab'],{type:'keys',combo:'ctrl+shift+t'});same(['switch tabs'],{type:'keys',combo:'ctrl+tab'});same(['turn the page'],{type:'keys',combo:'page down'});
  same(["what's this error mean",'what does this error mean'],{type:'help',topic:'point',ask:'explain'});
  same(["summarize what I'm looking at","translate what's on my screen","what's this app called"],{type:'help',topic:'screen-ask'});
  same(['did the file save','did my email send'],{type:'help',topic:'receipts',op:'worked'});same(['stop guiding me','end the tour'],{type:'numbers',op:'hide'});
  // Their neighbours stay what they were.
  for(const [t,type] of [['open the start menu','start-menu'],['hit the lights','ai'],['translate good morning to Spanish','ai'],['send an email to Anna','clarify']])assert.equal(route(t).type,type,t);
});
test('while numbers are on the screen, the number alone picks one',()=>{
  const {spokenPick}=require('../src/core/screen-control.cjs');
  assert.deepEqual(['Seven.','7','number twelve','to','For.','ate'].map(t=>spokenPick(t,12)),[7,7,12,2,4,8]);
  assert.deepEqual(['thirteen','zero','seven minutes','no','close','to do list','play one'].map(t=>spokenPick(t,12)),Array(7).fill(null));
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/numberOverlay\?\.items\.length>1\)\|\|currentChat\(\)\?\.pendingClarification\)return null/,'a question waiting for an answer comes first');
});
test('tick and untick name the state to end in, so saying it twice changes nothing (CAT-A326)',()=>{
  const {tickReply}=require('../src/core/screen-control.cjs');
  same(['tick remember me','check the remember me box','turn on the remember me toggle'],{type:'click',name:'remember me',want:'on'});
  same(['uncheck subscribe','untick the subscribe checkbox'],{type:'click',name:'subscribe',want:'off'});
  same(['untick the second box'],{type:'click',name:'checkbox',want:'off',pick:2});
  same(['tick the terms and conditions box'],{type:'click',name:'terms and conditions',want:'on'});
  // Words that only look like it keep their own tool.
  for(const [t,type] of [['tick off milk','task'],['turn on bluetooth','system'],['enable dark mode','system'],['check the weather','weather'],['toggle the checkbox','click']])assert.equal(route(t).type,type,t);
  assert.equal(route('toggle the checkbox').want,undefined);assert.notEqual(route('check my mail box').type,'click');
  const base={clicked:'Match case',kind:'CheckBox'};
  assert.match(tickReply({...base,unchanged:true,verified:true},'on','Notepad').message,/already ticked in Notepad, so I left it/);
  assert.deepEqual(tickReply({...base,verified:true},'off','Notepad').evidence,{state:'verified',method:'uia-read-back'});
  assert.equal(tickReply({...base,verified:false},'on','Notepad').evidence.state,'handoff','a press that did not take is never called done');
});
test('a waiting dialog is answered with its own words',()=>{
  same(["don't save","don't save the changes"],{type:'click',name:"don't save"});
  same(['press yes','say yes to the dialog'],{type:'click',name:'yes'});same(['press okay'],{type:'click',name:'ok'});
  same(['cancel the dialog'],{type:'keys',combo:'escape'});
  same(['what can I click','what buttons are there','what are my options here'],{type:'numbers',op:'show'});
  same(['which button saves this'],{type:'numbers',op:'find',query:'save'});
  same(['go to the address bar','focus the address bar'],{type:'keys',combo:'ctrl+l'});same(['tab three times'],{type:'keys',combo:'tab',repeat:3});
  for(const t of ['yes','no','cancel','ok'])assert.notEqual(route(t).type,'click','a bare word may answer Talby itself: '+t);
});
