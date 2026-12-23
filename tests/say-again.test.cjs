'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');
const {runSpeech}=require('../src/core/speech-output.cjs');
const {Again,pacedRate,hardWord,spellMessage,myQuestion}=require('../src/core/say-again.cjs');
const {openWork,workFiles}=require('../src/core/lost-found.cjs');
const read=text=>{const a=interpretRequest(text);return a.type==='speak'?`${a.op} ${a.pace||a.change||''}`.trim():a.type==='help'?a.topic:a.type;};
const NOW=new Date(2026,11,22,15,0).getTime(),MIN=60000,H=60*MIN;

test('the ways people say they missed it',()=>{
  for(const [text,want] of [['What?','repeat'],['Sorry?','repeat'],['Huh?','repeat'],['I didn’t catch that','repeat'],['Sorry, I didn’t get that','repeat'],['Pardon me?','repeat'],['Can you repeat that?','repeat'],['What was that?','repeat'],
    ['Say it slower','read slower'],['Say that again, slower','read slower'],['Can you repeat that more slowly, please?','read slower'],['Talby, read it a bit slower','read slower'],['Read it faster','read faster'],
    ['Slow down','rate slower'],['You’re talking too fast','rate slower'],['You speak too slowly','rate faster'],['Speak slower','rate slower'],
    ['Spell that','spell-that'],['How do you spell that?','spell-that'],['How is it spelled?','spell-that'],['What did I just ask?','my-question'],['What was my question?','my-question'],['What was the last thing I asked you?','my-question']])assert.equal(read(text),want,text);
});
test('an apology, a song, a word and a real question stay what they are',()=>{
  assert.equal(read('Sorry'),'calculation');assert.equal(read('Spell necessary'),'calculation');assert.equal(read('One more time'),'undo');assert.equal(read('Read that again'),'read');
  for(const text of ['Repeat the song','What did I ask Anna to do?','Tell me again tomorrow','What is slow cooking?','Repeat after me','Slow down the video','What was that song?'])assert.doesNotMatch(read(text),/^(?:repeat|read|rate|spell-that|my-question)/,text);
});
test('said again a little slower, slower still if asked twice, normal after that',()=>{
  const again=new Again();assert.equal(again.rate(1,NOW),.85);assert.equal(again.rate(1,NOW+5000),.7);assert.equal(again.rate(1,NOW+9000),.7);
  again.reset();assert.equal(again.rate(1,NOW+12000),.85);assert.equal(again.rate(1,NOW+10*MIN),.85,'a new conversation starts over');
  assert.equal(new Again().rate(.5,NOW),.5,'never below what a voice can do');assert.equal(pacedRate(2,'faster'),2);assert.equal(pacedRate(undefined,'slower'),.8);
});
test('“Say it slower” is once: the saved speed is not touched',async()=>{
  const said=[],engine={voices:async()=>[{name:'Zira',lang:'en-US',default:true}],speak:async x=>{said.push(x);return {started:true};}};
  const r=await runSpeech(validateAction(interpretRequest('Say it slower')),{engine,settings:{speechRate:1.25},lastAnswer:'Astana.',save:async()=>assert.fail('nothing may be saved')});
  assert.equal(said[0].rate,1);assert.equal(said[0].text,'Astana.');assert.match(r.message,/^“Astana\.” Said slower\. Say “Speak slower” to keep it that way\.$/);
  await assert.rejects(runSpeech({type:'speak',op:'read',pace:'slower'},{engine,lastAnswer:''}),/no answer to read yet/);
  await runSpeech({type:'speak',op:'read'},{engine,settings:{speechRate:1.25},lastAnswer:'Astana.'});assert.equal(said.at(-1).rate,1.25);
  assert.throws(()=>validateAction({type:'speak',op:'read',pace:'backwards'}));assert.throws(()=>validateAction({type:'speak',op:'stop',pace:'slower'}));
});
test('the hard word is the name in the answer, and a guess is never made between two',()=>{
  assert.equal(hardWord('Astana'),'Astana');assert.equal(hardWord('The capital of Kazakhstan is Astana.'),null,'two names');assert.equal(hardWord('It was written by Dostoevsky in 1866.'),'Dostoevsky');
  assert.equal(hardWord('The word is “accommodate”.'),'accommodate');assert.equal(hardWord('Timer set for 5 min.'),null);
  assert.equal(spellMessage('It was painted by Frida Kahlo.'),'F-R-I-D-A, K-A-H-L-O (Frida Kahlo).');assert.match(spellMessage('12 × 7 is 84.'),/^Which word\?/);assert.match(spellMessage(''),/^There’s nothing to spell yet/);
});
test('“What did I just ask?” skips itself and says when',()=>{
  const m=(text,ago)=>({role:'user',text,time:NOW-ago*MIN});
  assert.equal(myQuestion([m('Weather in Athens?',12),{role:'assistant',text:'Sunny.'},m('What did I just ask?',1),m('What did I just ask?',0)],NOW),'You asked “Weather in Athens?”, 12 min ago.');
  assert.match(myQuestion([m('What did I just ask?',0)],NOW),/^You haven’t asked me anything else/);assert.match(myQuestion([m('x '.repeat(300),5),m('What did I just ask?',0)],NOW),/…”, 5 min ago\.$/);
});
test('work opens again: the newest document that is still there, with a time if one is given',async()=>{
  for(const [text,when] of [['Open what I was working on','recently'],['Open the last thing I worked on','recently'],['Get back to work','recently'],['Reopen my last document','recently'],['Open what I was working on yesterday','yesterday'],['Open the document I was editing this morning','this morning']]){const a=interpretRequest(text);assert.equal(a.topic,'work-again',text);assert.equal(a.when,when,text);}
  assert.equal(interpretRequest('What was I working on?').topic,'lost-found');assert.equal(interpretRequest('Open Word').type,'app');
  const f=(name,ago)=>({name,time:NOW-ago}),recent=[f('holiday.jpg',MIN),f('gone.docx',5*MIN),f('Budget.xlsx',2*H),f('Notes.txt',26*H),f('Plan.docx',30*H)],opened=[];
  const deps={now:NOW,target:x=>x.name==='gone.docx'?'':'C:\\'+x.name,open:async p=>{opened.push(p);return '';}};
  const r=await openWork(recent,{when:'recently',...deps});assert.deepEqual(opened,['C:\\Budget.xlsx']);
  assert.equal(r.message,'Opened “Budget.xlsx”, last used today at 13:00. Before that: “Notes.txt” and “Plan.docx”. Say “Open the second one” for the first of those.');assert.equal(r.items[1].name,'Notes.txt');
  assert.match((await openWork(recent,{when:'yesterday',...deps})).message,/^Opened “Notes\.txt”, last used yesterday at 13:00\. Before that: “Plan\.docx”\. Say “Open the second one” for that one\.$/);
  assert.equal(workFiles(recent,{now:NOW}).some(x=>x.name==='holiday.jpg'),false);
  await assert.rejects(openWork([],{when:'recently',...deps}),/no document in it/);await assert.rejects(openWork([recent[1]],{when:'recently',...deps}),/“gone\.docx” isn’t there any more/);await assert.rejects(openWork(recent,{when:'this evening',...deps}),/can’t see a document you opened this evening/);
  await assert.rejects(openWork(recent,{...deps,open:async()=>'No app for this file'}),/couldn’t open “Budget\.xlsx”: No app/);
});
