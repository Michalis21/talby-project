'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{tidied,tidySelection,mayMeanChat,OPS}=require('../src/core/tidy-lines.cjs');
const ask=t=>interpretRequest(t,{messages:[]});
test('selected lines are tidied by saying so (CAT-A611)',()=>{
  for(const [t,op] of [['Sort these lines.','sort'],['Put this list in alphabetical order','sort'],['Sort this alphabetically','sort'],['Sort these lines from Z to A','sort-down'],['Reverse this list','reverse'],['Make this a bulleted list','bullets'],['Turn this into bullet points','bullets'],['Make this a numbered list','numbers'],['Number these lines','numbers'],['Number them','numbers'],['Remove the bullets','unlist'],['Remove the empty lines','no-blank'],['Remove duplicate lines','dedupe'],['Remove the duplicates','dedupe'],['Remove the extra spaces','spaces'],['Remove the line breaks','join'],['Put this on one line','one-line'],['Join these lines','one-line'],['Make this uppercase','upper'],['Make the selection lowercase','lower'],['Make this title case','title'],['How many words are selected?','count'],['Count the words in the selection','count']])
    assert.deepEqual(ask(t),{type:'click',name:'the selection',how:'select',edit:'tidy',put:op},t);
  for(const t of ['Sort my downloads by date','Sort the copied text','Make this sentence uppercase','Write a numbered list of fruit','Remove Anna from the list','Reverse the car','Delete this line'])assert.notEqual(ask(t).edit,'tidy',t);
  assert.equal(mayMeanChat('Turn this into bullet points.'),true);assert.equal(mayMeanChat('Sort these lines'),false);assert.equal(mayMeanChat('make the selection uppercase'),false);assert.equal(mayMeanChat('Sort my list'),true);
});
test('the same words come back, in a new order or dress',()=>{
  assert.equal(tidied('pear\nApple\n\nfig 10\nfig 9\n','sort'),'Apple\nfig 9\nfig 10\npear\n','numbers count as numbers, the last line break stays');
  assert.equal(tidied('1. pear\n2. apple','sort'),'1. apple\n2. pear','a numbered list is numbered again');
  assert.equal(tidied('• b\n• a','sort'),'• a\n• b');assert.equal(tidied('a\nb\nc','reverse'),'c\nb\na');
  assert.equal(tidied('a\n\n  b','bullets'),'• a\n\n  • b');assert.equal(tidied('- a\n- b','numbers'),'1. a\n2. b');assert.equal(tidied('1) a\n2) b','unlist'),'a\nb');
  assert.equal(tidied('a\nb\na\n','dedupe'),'a\nb\n');assert.equal(tidied('  a   b  \nc','spaces'),'  a b\nc');
  assert.equal(tidied('One line\nof a well-\nknown text.\n\nNext\npart.','join'),'One line of a well-known text.\n\nNext part.');
  assert.equal(tidied('a\r\nb','one-line'),'a b');assert.equal(tidied('2026 was good','unlist'),'2026 was good');assert.equal(tidied('-5 degrees','unlist'),'-5 degrees');
  for(const op of OPS.filter(o=>o!=='count'))assert.equal(typeof tidied('x\ny',op),'string',op);
});
test('it changes nothing it can’t see, in a terminal or in Talby, and says whether it landed',async()=>{
  const run=async(op,text,over={})=>{const pasted=[];let read=null;const window={handle:'A1',pid:5,app:'notepad',...over};
    const deps={front:async()=>window,selection:async()=>text,paste:async(t,w,landed)=>{pasted.push(t);return landed();},talbyPid:9,bridge:{selectText:async q=>{read=q;return over.reads===undefined?{state:'selected',selected:pasted.at(-1)}:over.reads;}}};
    let out;try{out=await tidySelection(op,deps);}catch(e){out={message:e.message};}return {out,pasted,read};};
  let r=await run('sort','b\na');assert.deepEqual(r.pasted,['a\nb']);assert.equal(r.out.evidence.state,'verified');assert.equal(r.out.edits,1);assert.deepEqual([r.read.query,r.read.until,r.read.whole],['a','b',true]);
  r=await run('sort','b\na',{reads:{state:'absent'}});assert.equal(r.out.evidence.state,'handoff');
  for(const [op,text,over,say] of [['sort','',{},/Nothing is selected/],['sort','one',{},/Only one line/],['sort','b\na',{app:'WindowsTerminal'},/terminal/],['sort','b\na',{pid:9},/in your app first/],['sort','a\nb',{},/already in order/],['count','two words',{},/^2 words and 9 characters in 1 line selected/]]){r=await run(op,text,over);assert.match(r.out.message,say);assert.deepEqual(r.pasted,[]);}
  assert.match((await run('bullets','a\nb',{app:'WINWORD'})).out.message,/plain text/);
});
