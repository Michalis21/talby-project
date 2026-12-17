'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseKeyCommand,validateKeyStep,keyCodes,describeKeys}=require('../src/core/key-press.cjs');
const {previewRoute}=require('../src/core/request-routing.cjs');
const route=t=>previewRoute(t,{messages:[],now:200000});

test('everyday key and scroll requests reach the app in front',()=>{
  const cases={'Press Enter':'enter','Hit Ctrl+S':'ctrl+s','Press control shift T':'ctrl+shift+t','Save this file':'ctrl+s','Select all':'ctrl+a','Paste it':'ctrl+v','Refresh the page':'f5','Go back':'alt+left','Go forward':'alt+right','Close this tab':'ctrl+w','Zoom in':'ctrl+plus','Zoom out':'ctrl+minus','Reset zoom':'ctrl+0','Page down':'page down','Go to the top':'ctrl+home','Press F5':'f5','Press escape':'escape'};
  for(const [said,combo] of Object.entries(cases)){const r=route(said);assert.equal(r.type,'keys',said);assert.equal(r.combo,combo,said);}
  assert.deepEqual(route('Hey Talby, scroll down please'),{route:'local',type:'keys',scroll:'down',repeat:3});
  assert.equal(route('Scroll up a lot').repeat,10);assert.equal(route('Scroll down a bit').repeat,1);
  assert.equal(route('Press tab three times').repeat,3);assert.equal(route('Press the down arrow 5 times').combo,'down');
});
test('shortcuts that control Windows itself, and plain letters, are never pressed',()=>{
  for(const t of ['press alt f4','press alt tab'])assert.equal(parseKeyCommand(t).type,'clarify',t);
  assert.equal(parseKeyCommand('press a'),null);
  assert.equal(parseKeyCommand('press enter 25 times').type,'clarify');
  for(const bad of [{type:'keys',combo:'alt+f4',repeat:1},{type:'keys',combo:'win+l',repeat:1},{type:'keys',combo:'ctrl+ctrl+s',repeat:1},{type:'keys',combo:'q',repeat:1},{type:'keys',combo:'enter',repeat:21},{type:'keys',scroll:'left',repeat:1},{type:'keys',combo:'enter',repeat:1,extra:1}])
    assert.throws(()=>validateKeyStep(bad),JSON.stringify(bad));
});
test('nearby requests keep their meaning',()=>{
  assert.equal(route('Copy that').op,'copy-answer');assert.equal(route('Minimize all windows').type,'show-desktop');
  assert.equal(route('Open Chrome').type,'app');assert.equal(route('Pause the music').type,'media');
  assert.notEqual(route('Save my notes as a PDF').type,'keys');
});
test('helper packet and wording',()=>{
  assert.deepEqual(keyCodes({type:'keys',combo:'ctrl+shift+t',repeat:1}),{mods:3,key:0x54});
  assert.deepEqual(keyCodes({type:'keys',combo:'alt+left',repeat:1}),{mods:4,key:0x25});
  assert.equal(keyCodes({type:'keys',scroll:'down',repeat:3}),null);
  assert.equal(describeKeys({type:'keys',combo:'ctrl+s',repeat:1}),'Press Ctrl+S');
  assert.equal(describeKeys({type:'keys',combo:'tab',repeat:3}),'Press Tab 3 times');
  assert.equal(describeKeys({type:'keys',scroll:'up',repeat:3}),'Scroll up');
});
test('click a button by name in the app in front',()=>{
  const {parseClickCommand,validateClickStep}=require('../src/core/key-press.cjs');
  assert.deepEqual(route('Click Save'),{route:'local',type:'click',name:'save'});
  assert.equal(route('Click on the Send button').name,'send');assert.equal(route('Tap OK').name,'ok');assert.equal(route('Press the play button').name,'play');
  assert.equal(route('Click Save 2').pick,2);assert.equal(route('Click the second Save').pick,2);
  assert.equal(route('Press Enter').type,'keys');assert.equal(route('Click control 5 in window 1').type,'desktop-act');
  assert.equal(route('Click the first link').route,'clarification');
  assert.equal(parseClickCommand('click it'),null);assert.equal(parseClickCommand('press play'),null);
  assert.throws(()=>validateClickStep({type:'click',name:'x',pick:10}));assert.throws(()=>validateClickStep({type:'click',name:''}));
});
test('show numbers, click a number, hide numbers',()=>{
  const {validateNumbersStep}=require('../src/core/key-press.cjs');
  assert.deepEqual(route('Show numbers'),{route:'local',type:'numbers',op:'show'});
  assert.deepEqual(route('Hide numbers'),{route:'local',type:'numbers',op:'hide'});
  assert.deepEqual(route('Click 7'),{route:'local',type:'numbers',op:'click',number:7});
  assert.equal(route('Number 12').number,12);assert.notEqual(route('7').type,'numbers');
  assert.throws(()=>validateNumbersStep({type:'numbers',op:'click',number:100}));assert.throws(()=>validateNumbersStep({type:'numbers',op:'show',number:1}));
});
test('"show me how" points at a control in the app in front and never clicks',()=>{
  const {parseIntent}=require('../src/core/intent.cjs');const {rankControls}=require('../src/core/key-press.cjs');
  for(const [s,q] of [['Where is the share button?','share'],['Show me where the print button is','print'],['Show me how to share this in this app','share this'],['Highlight the send button','send'],['Show me the menu','menu'],['Where is the bold option','bold']])assert.deepEqual(parseIntent(s),{type:'numbers',op:'find',query:q},s);
  for(const s of ['Where is Settings?','Where is my resume?','Show me how to bake bread','Where is Paris?'])assert.notEqual(parseIntent(s).type,'numbers',s);
  const items=[{name:'Share'},{name:'File'},{name:'Insert picture'},{name:'Settings and more'},{name:'Print'},{name:'Send'}];
  assert.deepEqual(rankControls(items,'share this').map(i=>i.name),['Share','Send']);
  assert.deepEqual(rankControls(items,'to add a picture').map(i=>i.name),['Insert picture']);
  assert.deepEqual(rankControls(items,'preferences').map(i=>i.name),['Settings and more']);
  assert.deepEqual(rankControls(items,'zzz'),[]);
  assert.throws(()=>require('../src/core/key-press.cjs').validateNumbersStep({type:'numbers',op:'find',query:'x',number:2}));
});

test('Browser shortcuts by name: bookmark, private window, paste as plain text',()=>{
  for(const [said,combo] of [['bookmark this page','ctrl+d'],['add this page to my favorites','ctrl+d'],['open a new incognito window','ctrl+shift+n'],['go incognito','ctrl+shift+n'],['open an inprivate window','ctrl+shift+n'],['paste as plain text','ctrl+shift+v'],['paste without formatting','ctrl+shift+v']])
    assert.equal(parseKeyCommand(said)?.combo,combo,said);
});
test('pointing phrasings find the control instead of going to the AI (CAT-A276)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const [said,q] of [['Point at Save','save'],['Point to the Share button','share'],['Show me where the Save button is','save'],['Underline Export','export']]){const i=interpretRequest(said);assert.equal(i.type,'numbers',said);assert.equal(i.op,'find');assert.equal(i.query,q);}
  assert.notEqual(interpretRequest('Mark this email as read').op,'find');assert.equal(interpretRequest('Show me where my resume is').type!=='numbers',true);
});

test('pointing at a control next to another: parsed with a direction and found by position',()=>{
  const {parseKeyPress}=require('../src/core/key-press.cjs');
  const guide=require('../src/core/control-guide.cjs');
  const r=require('../src/core/request-routing.cjs').previewRoute('Show me the icon next to Search',{messages:[],now:2e5});
  assert.deepEqual([r.type,r.op,r.query,r.near],['numbers','find','search','next']);
  assert.equal(require('../src/core/request-routing.cjs').previewRoute('highlight the field below Name',{messages:[],now:2e5}).near,'below');
  const b=(x,y)=>({x,y,width:80,height:30});
  const items=[{name:'Search',bounds:b(100,100)},{name:'Mic',bounds:b(190,100)},{name:'Menu',bounds:b(400,100)},{name:'Name',bounds:b(100,200)},{name:'Email',bounds:b(100,260)}];
  assert.equal(guide.neighbor(items,'Search','next').name,'Mic');
  assert.equal(guide.neighbor(items,'Mic','left').name,'Search');
  assert.equal(guide.neighbor(items,'Name','below').name,'Email');
  assert.equal(guide.neighbor(items,'Email','below'),null);
});

test('typed text ends at an explicit "then" or ", and" before a real command, and keeps its own "and"',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  const steps=t=>interpretRequest(t,{messages:[],now:2e5}).steps.map(s=>s.type==='keys'&&s.text!==undefined?'type:'+s.text:s.type==='window'?'window:'+s.op+':'+s.app:s.type==='keys'?'key:'+s.combo:s.type+':'+s.target);
  assert.deepEqual(steps('Open Notepad and type hello then close notepad'),['app:notepad','type:hello','window:close:notepad']);
  assert.deepEqual(steps('Open Notepad, type my notes, and close notepad'),['app:notepad','type:my notes','window:close:notepad']);
  assert.deepEqual(steps('Open Notepad and type salt and pepper and press enter'),['app:notepad','type:salt and pepper','key:enter']);
  assert.deepEqual(steps('Open Notepad and type black and white'),['app:notepad','type:black and white']);
  assert.deepEqual(steps('Open Notepad, type hello, press enter, type world'),['app:notepad','type:hello','key:enter','type:world']);
  assert.deepEqual(steps('Open Notepad and type tea, coffee and milk'),['app:notepad','type:tea, coffee and milk']);
  assert.deepEqual(steps('Open Notepad, paste, and save'),['app:notepad','key:ctrl+v','key:ctrl+s']);
});

test('bare "copy" presses Ctrl+C, so "Switch to Notepad, select all, and copy" is one plan; "copy that" still copies the answer',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  assert.deepEqual(interpretRequest('copy',{messages:[],now:2e5}),{type:'keys',combo:'ctrl+c',repeat:1});
  assert.deepEqual(interpretRequest('Switch to Notepad, select all, and copy',{messages:[],now:2e5}).steps.map(s=>s.combo||s.op),['focus','ctrl+a','ctrl+c']);
  assert.equal(interpretRequest('copy that',{messages:[],now:2e5}).type,'clipboard');
});

test('a comma list after "Open X" never turns editing words into apps to start',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  const r=interpretRequest('Open Notepad, select all, and delete',{messages:[],now:2e5});
  assert.ok(!(r.steps||[]).some(s=>s.type==='start-app'),JSON.stringify(r));
  assert.deepEqual(interpretRequest('Open Word, Excel and PowerPoint',{messages:[],now:2e5}).steps.map(s=>s.target),['word','excel','powerpoint']);
});
