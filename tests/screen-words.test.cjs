'use strict';
// CAT-A503: short labels read from a window's own pixels, and the separate yes before they may be sent.
const test=require('node:test'),assert=require('node:assert/strict');
const {screenWords,withWords}=require('../src/core/screen-words.cjs');const ca=require('../src/core/cloud-actions.cjs'),moves=require('../src/core/learned-moves.cjs');
const w=(text,x,y=10,width=text.length*10)=>({text,x,y,width,height:20});
const window={app:'Paint box',title:'Drawing',handle:'B2',pid:9,bounds:{x:100,y:100,width:500,height:300}};
const read=(...lines)=>({width:1000,height:600,lines:lines.map(words=>({words}))});

test('a row of labels becomes one item each, with a point in window coordinates',()=>{
  const {items}=screenWords(read([w('File',0),w('Edit',80),w('Word',200),w('wrap',245)]),window);
  assert.deepEqual(items.map(i=>i.name),['File','Edit','Word wrap']);
  assert.deepEqual(items[0].point,{x:110,y:110});assert.equal(items[0].kind,'Words');
});
test('sentences, emails, long numbers and secrets are left out of what may be sent, but stay readable here',()=>{
  const {items,text}=screenWords(read([w('Dear',0),w('Anna',45),w('see',90),w('you',125),w('at',160),w('six',185)],[w('anna@mail.example',0,50)],[w('6912345678',0,90)],[w('Password',0,130)],[w('Brush',0,170)]),window);
  assert.deepEqual(items.map(i=>i.name),['Brush']);assert.match(text,/Dear Anna/);
});
test('controls Windows names come first and are not repeated',()=>{
  assert.deepEqual(withWords([{name:'Save',ref:'1'}],[{name:'save',ref:'words:1'},{name:'Brush',ref:'words:2'}]).map(i=>i.name),['Save','Brush']);
});
function canvas(){
  const s={labels:['Brush','Eraser'],did:[],asked:[]};
  const deps={settle:0,look:async()=>({window,items:[]}),words:async()=>'',keys:async()=>{},open:async()=>true,
    see:async()=>({items:s.labels.map((name,i)=>({ref:'words:1.'+i,name,kind:'Words',point:{x:1,y:i}})),text:s.labels.join(' ')}),
    click:async item=>{s.did.push(item.name+'@'+item.point.y);if(item.name==='Brush')s.labels.push('Brush size');}};
  const ask=async m=>{s.asked.push(m[1].content);return JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:'Brush size',say:''});};
  return {s,deps,ask};
}
test('an app without names asks for its own yes before any words are sent, then works',async()=>{
  const {s,deps,ask}=canvas(),goal='Pick the brush';
  const first=await ca.runCloudAction({goal,ask,...deps});
  assert.equal(first.state,'words');assert.equal(s.asked.length,0);assert.deepEqual(s.did,[]);
  const then=await ca.runCloudAction({goal,ask,resume:first.run,maySee:true,...deps});
  assert.equal(then.state,'done');assert.deepEqual(s.did,['Brush@0']);assert.match(s.asked[0],/1\. Words: Brush/);assert.match(ca.report(then),/names and short words/);
  // Repeated from memory: read again on this PC, nothing asked, no consent needed.
  const kept=moves.learn([],{goal,result:then}),two=canvas(),again=await ca.runCloudAction({goal,known:moves.recall(kept,goal,'Paint box'),ask:two.ask,...two.deps});
  assert.equal(again.state,'done');assert.equal(two.s.asked.length,0);
});
test('a plan that finds nothing among many names tries the words once, and a risky word still waits',async()=>{
  const s={asked:0,did:[]},named=['A','B','C','D','E'].map(name=>({ref:'1.'+name.charCodeAt(0),name,kind:'Button'}));
  const deps={settle:0,maySee:true,look:async()=>({window,items:named}),words:async()=>'',keys:async()=>{},open:async()=>true,click:async i=>s.did.push(i.name),see:async()=>({items:[{ref:'words:1.1',name:'Send',kind:'Words',point:{x:1,y:1}}],text:'Send'}),
    ask:async()=>JSON.stringify(s.asked++?{steps:[{do:'click',n:6}],finished:true,expect:'x',say:''}:{steps:[],finished:false,expect:'',say:'Not in the list.'})};
  const r=await ca.runCloudAction({goal:'g',...deps});assert.equal(r.state,'approval');assert.deepEqual(s.did,[]);assert.equal(s.asked,2);
});

// CAT-A504: turn-based games that show words or numbers.
const {interpretRequest}=require('../src/core/request-routing.cjs');
test('games: asked in everyday words, never confused with music',()=>{
  const goal=t=>ca.cloudGoal(t,interpretRequest(t,{messages:[]}));
  for(const t of ['Play this game for me','Play 2048','Play chess against me','Make the next move','Solve this sudoku'])assert.equal(goal(t),t);
  for(const t of ['Play Coldplay','Play the first video','Play the new game trailer on YouTube','Play my playlist'])assert.ok(!ca.isGame(t),t);
});
// A small 2048: arrow keys move, the numbers are painted.
function board(){
  let n=2;const s={asked:[],keys:0};
  const deps={settle:0,game:true,maySee:true,look:async()=>({window,items:[]}),words:async()=>'',open:async()=>true,click:async()=>{},keys:async()=>{s.keys++;n++;},
    see:async()=>({items:[{ref:'words:1.1',name:String(n),kind:'Words',point:{x:1,y:1},at:[25,40]}],text:String(n)})};
  const ask=async m=>{s.asked.push(m);return JSON.stringify({steps:[{do:'key',combo:'left'},{do:'key',combo:'up'}],finished:false,expect:'',say:''});};
  return {s,deps,ask};
}
test('a game is played from the numbers and where they stand, pauses, and goes on with “continue”',async()=>{
  const {s,deps,ask}=board(),r=await ca.runCloudAction({goal:'Play 2048',ask,...deps});
  assert.equal(r.state,'paused');assert.equal(r.requests,ca.GAME.requests);assert.equal(s.keys,ca.GAME.requests*2);assert.match(r.message,/20 moves so far.*continue/);
  assert.match(s.asked[0][1].content,/Words: 2 \(25, 40\)/);assert.match(s.asked[0][0].content,/This is a game/);
  const more=await ca.runCloudAction({goal:'Play 2048',resume:r.run,ask,...deps});assert.equal(more.requests,ca.GAME.requests*2);
});
test('a game leaves free requests for the rest of the day, and needs the words’ own yes',async()=>{
  const {deps,ask}=board();let left=12;
  const r=await ca.runCloudAction({goal:'Play 2048',left:()=>left,ask:async m=>{left--;return ask(m);},...deps});
  assert.equal(r.state,'stuck');assert.equal(left,10);assert.match(r.message,/leave you 10 free AI requests/);
  assert.equal((await ca.runCloudAction({goal:'Play 2048',ask,...deps,maySee:false})).state,'words');
});
