'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {ClipboardHistory,parseClipboardHistory,validateClipHistoryStep,runClipHistory,looksSecret}=require('../src/core/clipboard-history.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

function fake(){
  let text='',formats=['text/plain'];const snippets=[];
  const history=new ClipboardHistory({read:()=>text,formats:()=>formats,now:()=>1});
  const copy=async(t,f=['text/plain'])=>{text=t;formats=f;await history.poll();};
  const env={history,snippetNames:[],writeText:async t=>{text=t;history.last=t;return text;},saveSnippet:async(name,t)=>{snippets.push({name,text:t});env.snippetNames.push(name);}};
  return {history,copy,env,snippets,get text(){return text;}};
}

test('clipboard history requests in English and Greek',()=>{
  const cases=[['Turn on clipboard history',{type:'clip-history',op:'on'}],['Ενεργοποίησε το ιστορικό προχείρου',{type:'clip-history',op:'on'}],['Turn off clipboard history',{type:'clip-history',op:'off'}],
    ['Show my clipboard history',{type:'clip-history',op:'list'}],['Find the link I copied earlier.',{type:'clip-history',op:'find',kind:'link'}],['Βρες το link που αντέγραψα',{type:'clip-history',op:'find',kind:'link'}],
    ['Find the text about invoices that I copied',{type:'clip-history',op:'find',kind:'text',query:'invoices'}],['Copy the previous text I copied.',{type:'clip-history',op:'copy',item:2}],['Copy clipboard item 3',{type:'clip-history',op:'copy',item:3}],
    ['Keep this link in my saved clipboard items.',{type:'clip-history',op:'pin',item:1}],['Pin clipboard item 2',{type:'clip-history',op:'pin',item:2}]];
  for(const [t,want] of cases){assert.deepEqual(parseIntent(t),want,t);assert.deepEqual(interpretRequest(t),want,t);validateAction(want);assert.ok(actionReview(want).data,t);}
  assert.equal(parseIntent('What did I just copy').type,'clipboard','reading the clipboard keeps its own command');
  assert.throws(()=>validateClipHistoryStep({type:'clip-history',op:'copy',item:0}));
  assert.throws(()=>validateClipHistoryStep({type:'clip-history',op:'on',extra:1}));
});

test('nothing is kept until it is turned on, and turning it off erases it',async()=>{
  const f=fake();await f.copy('before');assert.equal(f.history.items.length,0);
  await assert.rejects(runClipHistory({type:'clip-history',op:'list'},f.env),e=>e.notStarted&&/Turn on clipboard history/.test(e.message));
  let r=await runClipHistory({type:'clip-history',op:'on'},f.env);assert.match(r.message,/memory only/);validateActionResult('clip-history',r,{type:'clip-history',op:'on'});
  await f.copy('before');assert.equal(f.history.items.length,0,'what was already copied is not taken');
  await f.copy('Meeting notes for Tuesday');await f.copy('https://example.com/projects/talby?tab=2');await f.copy('call 210 123 4567');
  assert.equal(f.history.items.length,3);assert.equal(f.history.items[0].text,'call 210 123 4567');
  r=await runClipHistory({type:'clip-history',op:'off'},f.env);assert.equal(f.history.items.length,0);assert.equal(f.history.on,false);assert.match(r.message,/erased/);
  await f.copy('after');assert.equal(f.history.items.length,0);
});

test('passwords and private clipboard content are skipped',async()=>{
  const f=fake();await f.history.start();
  await f.copy('Tr0ub4dor&3x!');await f.copy('correct horse battery staple');await f.copy('secret note',['text/plain','ExcludeClipboardContentFromMonitorProcessing']);
  assert.deepEqual(f.history.items.map(x=>x.text),['correct horse battery staple']);assert.equal(f.history.skipped,2);
  assert.equal(looksSecret('https://Example.com/A1'),false);assert.equal(looksSecret('hello'),false);assert.equal(looksSecret('Xy7#kq92Lm'),true);
  await f.copy('x'.repeat(9000));assert.equal(f.history.items[0].text.length,5000);assert.equal(f.history.items[0].truncated,true);
  for(let i=0;i<40;i++)await f.copy('item '+i);assert.equal(f.history.items.length,30);
});

test('find, copy back and pin, each read back',async()=>{
  const f=fake();await f.history.start();
  await f.copy('See https://example.com/board for the plan');await f.copy('Invoice 2041 is due Friday');await f.copy('lunch at 1');
  let r=await runClipHistory({type:'clip-history',op:'find',kind:'link'},f.env);assert.equal(f.text,'https://example.com/board');assert.equal(r.evidence.method,'clipboard-read-back');validateActionResult('clip-history',r,{type:'clip-history',op:'find',kind:'link'});
  r=await runClipHistory({type:'clip-history',op:'find',kind:'text',query:'invoice'},f.env);assert.equal(f.text,'Invoice 2041 is due Friday');
  await assert.rejects(runClipHistory({type:'clip-history',op:'find',kind:'email'},f.env),e=>e.notStarted);
  await f.history.poll();
  r=await runClipHistory({type:'clip-history',op:'copy',item:2},f.env);assert.match(r.message,/Copied again/);
  await assert.rejects(runClipHistory({type:'clip-history',op:'copy',item:9},f.env),/only 3 items/);
  r=await runClipHistory({type:'clip-history',op:'pin',item:3},f.env);assert.equal(f.snippets.length,1);assert.match(f.snippets[0].name,/^Pinned example\.com\/board/);
  await runClipHistory({type:'clip-history',op:'pin',item:3},f.env);assert.notEqual(f.snippets[1].name,f.snippets[0].name,'a second pin never replaces the first');
  const list=await runClipHistory({type:'clip-history',op:'list'},f.env);assert.match(list.message,/1\. /);
});

test('history records nothing while Talby borrows the clipboard',async()=>{
  const {ClipboardHistory}=require('../src/core/clipboard-history.cjs');
  let value='before';const h=new ClipboardHistory({read:()=>value});await h.start();
  h.pause();value='the selection Talby copied';assert.equal(await h.poll(),false);
  value='before';await h.resume();assert.equal(await h.poll(),false);assert.equal(h.items.length,0);
  value='the person copies something';assert.equal(await h.poll(),true);assert.equal(h.items.length,1);
});
