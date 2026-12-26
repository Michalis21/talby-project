'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {guideFor}=require('../src/core/how-it-works.cjs'),ca=require('../src/core/cloud-actions.cjs');
test('the planner is told how the thing in front works (CAT-A594)',()=>{
  const window={title:'2048 - Google Chrome',app:'chrome'};
  assert.match(guideFor(window),/arrow keys/);assert.match(guideFor({title:'Book1 - Excel',app:'EXCEL'}),/formula/);assert.equal(guideFor({title:'Desk check',app:'desk'}),'');
  assert.match(ca.buildMessages('play it',{window,items:[]},[],true)[1].content,/How this works: 2048/);
});
test('a task is taken to its place first (CAT-A598)',()=>{
  const at={title:'Desktop',app:'explorer'};
  for(const [goal,place] of [['play chess','lichess.org'],['draw a cat','Paint'],['like the first video on YouTube','youtube'],['add my song on spotify','spotify']])assert.equal(ca.placeFor(goal,at),place,goal);
  for(const goal of ['turn on word wrap','rename the chess folder','search for chess openings'])assert.equal(ca.placeFor(goal,at),null,goal);
  assert.equal(ca.placeFor('play chess',{title:'Play Chess - lichess.org',app:'chrome'}),null);
  assert.match(guideFor({title:'lichess.org',app:'chrome'}),/never against people/);
});

test('the same menu is not pressed a third time, but a number key is (CAT-A599)',()=>{
  const run={};assert.deepEqual([1,2,3].map(()=>ca.circling(run,'User settings')),[false,false,true]);
  assert.deepEqual([1,2,3].map(()=>ca.circling(run,'One')),[false,false,false]);
});

test('a switch in front is flipped with no AI and read back (CAT-A660)',async()=>{
  const items=[{name:'Word wrap',kind:'CheckBox',state:'off',ref:'1'}],window={app:'notepad',title:'Notes',handle:1};
  const result=await ca.runCloudAction({goal:'Turn on word wrap',look:async()=>({window,items:items.map(i=>({...i}))}),words:async()=>'',click:async()=>{items[0].state='on';},keys:async()=>{},open:async()=>true,wait:async()=>{},ask:async()=>{throw new Error('no AI');},capable:true});
  assert.match(ca.report(result),/“Word wrap” is now on/);
  assert.equal(ca.switchAsked('turn off the firewall',[{name:'Firewall',state:'on'}]),null);
});

test('a game by any name is recognised and searched for (CAT-A661)',()=>{
  assert.equal(ca.isGame('Hey talby play until the end krillion'),true);
  assert.equal(ca.placeFor('play until the end krillion',{title:'Desktop',app:'explorer'}),'search:play krillion game online');
  assert.equal(ca.placeFor('play until the end krillion',{title:'Krillion',app:'chrome'}),null);
  assert.equal(ca.isGame('play some ambient music'),false);
});

test('a request with several steps is a task, not a question (CAT-A662)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),goal=t=>ca.cloudGoal(t,interpretRequest(t,{messages:[]}),{smart:true});
  assert.ok(goal('Hey tabby make a brief about ai and send it to my boss and arrange a meeting at 5 with my boss again'));
  assert.equal(goal('make me laugh and tell me about ai'),null);
});

test('a match against people is opened and handed over (CAT-A665)',()=>{
  const goal='Hey talby open chess and play online with a player';
  assert.match(ca.buildMessages(goal,{window:{app:'chrome',title:'x'},items:[]},[])[1].content,/Never make a move/);
  assert.equal(ca.placeFor('open chess and play online with a player',{title:'Desktop',app:'explorer'}),'lichess.org');
  assert.equal(ca.isGame('play chess with someone'),false);
});

test('someone like “my boss” is never guessed (CAT-A666)',()=>{
  const says=goal=>ca.buildMessages(goal,{window:{app:'chrome',title:'x'},items:[]},[])[1].content;
  assert.match(says('open gmail and sent an email apologising for today’s absence, send it to my boss'),/My boss.*Never make up/s);
  assert.doesNotMatch(says('open my boss fight game'),/Never make up/);
});

test('a detailed task is done on screen, not refused or cut to one command (CAT-A667)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),goal=t=>ca.cloudGoal(t,interpretRequest(t,{messages:[]}),{smart:true});
  for(const t of ['In Gmail, find promotional emails from the last 30 days and list the five senders that email me most.',
    'Move screenshots on my Desktop to a Screenshots folder and PDFs to Documents/PDFs. Leave everything else.',
    'Find flights from Chicago to Austin on March 12, back March 15, under $300. List the top three and don’t book.'])assert.equal(goal(t),t);
  assert.equal(goal('Open Gmail'),null);assert.equal(goal('search the web for flights to Austin'),null);
});

test('chess with a bot is a game, not a music player (CAT-A674)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const t of ['hey talby play chess with a bot','play checkers against the computer','play chess vs the engine'])assert.equal(ca.cloudGoal(t,interpretRequest(t,{messages:[]}),{smart:true}),t,t);
});
