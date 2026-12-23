'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('everyday requests Talby can do itself no longer go to the AI',()=>{
  for(const [said,want] of [
    ['How many tasks do I have',{type:'task',op:'list',filter:'open'}],['What’s due today',{type:'task',op:'list',filter:'today'}],['Finish the last task',{type:'task',op:'done',ref:'last'}],
    ['How long until my alarm',{type:'timer-list'}],['What does the stopwatch say',{type:'stopwatch',op:'status'}],['How’s my battery?',{type:'system',control:'battery'}],
    ['Find on this page',{type:'keys',combo:'ctrl+f',repeat:1}]])assert.deepEqual(interpretRequest(said),want,said);
  for(const said of ['Give me a random number','Tip 15 percent on 60','Tip 10% on €45'])assert.equal(interpretRequest(said).type,'calculation',said);
  for(const said of ['How long until Christmas dinner is ready in a slow cooker','Give me a tip on writing better'])assert.equal(interpretRequest(said).type,'ai',said);
});

test('a named break reminder repeats, and an older copy can be pasted by saying so',()=>{
  const r=interpretRequest('Take a break reminder every hour');assert.deepEqual([r.type,r.text,r.rule.every],['recurring','take a break',1]);
  assert.equal(interpretRequest('Set up a water reminder every 2 hours').text,'drink water');
  assert.match(interpretRequest('Stretch reminder every 45 minutes').message||'',/every hour or more|When should I remind you/);
  assert.deepEqual(interpretRequest('Paste the second thing I copied'),{type:'clip-history',op:'copy',item:2});
});

test('a battery reminder needs no words of its own, and selected words can be counted either way',()=>{
  const r=interpretRequest('Remind me when the battery is low');assert.deepEqual([r.topic,r.op,r.rule.on,r.rule.at],['rules','add','battery-low',20]);
  assert.equal(interpretRequest('Count the words in the selected text').put,'count');
});

test('the last download and two apps side by side, said the short way',()=>{
  assert.deepEqual(interpretRequest('Open the folder of my last download'),{type:'known-folder',folder:'downloads'});
  assert.equal(interpretRequest('Where is my last download?').op,'recent');
  assert.deepEqual(interpretRequest('Snap Chrome left and Word right').clarification,{kind:'desktop-split',requested:{left:'chrome',right:'word'}});
});

test('camera, the busiest app and time left, said the everyday way',()=>{
  assert.deepEqual(interpretRequest('Take a selfie'),{type:'start-app',name:'camera'});
  assert.equal(interpretRequest('What is using the most memory?').control,'health');
  assert.equal(interpretRequest('How much longer on the timer').type,'timer-list');
  assert.equal(interpretRequest('Take a picture of the screen').type,'screenshot');
});

test('email in a list of apps, screenshots and a lost window',()=>{
  assert.deepEqual(interpretRequest('Open my email and calendar').steps.map(s=>s.name),['mail','calendar']);
  assert.equal(interpretRequest('Open email and Chrome').steps.length,2);
  for(const said of ['Show my recent screenshots','Where did my screenshot go'])assert.deepEqual(interpretRequest(said),{type:'known-folder',folder:'screenshots'},said);
  assert.deepEqual(interpretRequest('Where did my window go'),{type:'window',op:'restore',target:'current'});
});

test('“get me ready for …” is a situation, never an app to install',()=>{
  for(const [said,name] of [['Get me ready for a meeting','call'],['Set me up for my video call','call'],['Get me ready for a movie','movie'],['Get me ready for bed','sleep'],['Get me set up for a presentation','present']])
    assert.deepEqual(interpretRequest(said),{type:'help',topic:'situation',op:'start',name},said);
  for(const said of ['Get me set up for work','Get me up to speed'])assert.notEqual(interpretRequest(said).host,'apps.microsoft.com',said);
  assert.equal(interpretRequest('Get me VLC').host,'apps.microsoft.com');
});
