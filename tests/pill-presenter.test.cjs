'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {graphemes,excerpt,fitExcerpt,project,safeLink,createReveal}=require('../src/ui/pill-presenter.js');
function clock(){let time=0,id=0;const jobs=new Map(),writes=[];const reveal=createReveal({write:(text,meta)=>writes.push({text,...meta}),schedule:fn=>{jobs.set(++id,fn);return id;},cancel:key=>jobs.delete(key),now:()=>time});return {reveal,writes,jobs,tick(ms=16){time+=ms;const queued=[...jobs.values()];jobs.clear();queued.forEach(fn=>fn(time));},drain(){for(let i=0;jobs.size&&i<30;i++)this.tick();assert.equal(jobs.size,0);}};}

test('backend presentation rest preserves canonical answers and never hides unresolved work',()=>{
  const response={id:'answer',role:'assistant',text:'Canonical answer stays in main.',status:'completed'};
  const state={messages:[response],voice:{phase:'wake'},mic:{state:'ready'},state:'success',interaction:{compact:true}};
  assert.equal(project(state).compact,true);assert.equal(project(state).text,'');assert.equal(response.text,'Canonical answer stays in main.');
  for(const patch of [{interaction:{compact:true,pending:{id:'question',question:'Choose a window'}}},{extensionPolicy:{pending:{id:'approval',title:'Approve this action'}}},{voice:{phase:'capturing'}},{voice:{phase:'transcribing'}},{state:'error'}]){const result=project({...state,...patch});assert.equal(result.compact,false);assert.notEqual(result.mode,'idle');}
  response.status='streaming';assert.equal(project(state).compact,false);
});
test('pill excerpt preserves the canonical source and mixed-script graphemes',()=>{
  const source='Έτοιμο το χρονόμετρο · timer 23′. '+('Η απάντηση συνεχίζεται κανονικά. '.repeat(20));
  const result=excerpt(source,100);assert.equal(result.shortened,true);assert.ok(result.text.endsWith('…'));assert.ok(source.startsWith(result.text.slice(0,-1)));assert.equal(source.length>result.text.length,true);
  assert.deepEqual(graphemes('άe\u0301👩‍💻'),['ά','é','👩‍💻']);assert.deepEqual(excerpt('Όλα έτοιμα.',100),{text:'Όλα έτοιμα.',shortened:false});
});
test('projection never resurrects past answers and trusts actual voice/task states',()=>{
  const state={messages:[{id:'old',role:'assistant',text:'Old answer'},{id:'user',role:'user',text:'New request'}],voice:{phase:'wake'},state:'thinking',requestPending:true};
  assert.equal(project(state).text,'');assert.equal(project(state).mode,'thinking');
  state.messages.push({id:'new',role:'assistant',text:'Νέα απάντηση',status:'streaming'});assert.equal(project(state).mode,'responding');assert.equal(project(state).text,'Νέα απάντηση');
  state.voice.phase='capturing';state.mic={state:'ready'};assert.equal(project(state).mode,'listening');
  state.mic.state='error';assert.notEqual(project(state).mode,'listening');
  state.mic.state='ready';state.settings={voiceEnabled:false};assert.notEqual(project(state).mode,'listening');
  state.desktop={focusRequest:{id:'approved-click'}};assert.equal(project(state).mode,'approval');assert.equal(project(state).focus.id,'approved-click');
  state.voice.preview={id:'preview',text:'Uncertain words'};assert.equal(project(state).mode,'review');assert.equal(project(state).text,'Uncertain words');
});
test('progressive text paints actual first words immediately then catches a fast stream',()=>{
  const c=clock();c.reveal.set('one','First available words',{complete:false});assert.ok(c.writes[0].text.length>0);assert.equal(c.writes[0].generating,true);
  c.tick();const before=c.writes.at(-1).text;c.reveal.set('one','First available words '+('Greek Ελληνικά '.repeat(40)),{complete:false});c.tick();assert.ok(c.writes.at(-1).text.startsWith(before));
  c.reveal.set('one','First available words '+('Greek Ελληνικά '.repeat(40)),{complete:true});c.drain();assert.equal(c.writes.at(-1).text,'First available words '+('Greek Ελληνικά '.repeat(40)));assert.equal(c.writes.at(-1).generating,false);
});
test('new message, cancellation and reduced motion cannot leave stale reveal jobs',()=>{
  const c=clock();c.reveal.set('old','A long old answer '.repeat(80),{complete:false});c.tick();c.reveal.set('new','Cancelled',{complete:true,immediate:true});assert.equal(c.jobs.size,0);c.tick();assert.equal(c.writes.at(-1).text,'Cancelled');
  c.reveal.set('third','Another answer '.repeat(10));c.reveal.flush();assert.equal(c.jobs.size,0);assert.equal(c.writes.at(-1).complete,true);c.reveal.dispose();c.reveal.set('fourth','Never rendered');assert.equal(c.jobs.size,0);
  const writes=[];const reduced=createReveal({write:text=>writes.push(text),schedule:()=>assert.fail('Reduced motion scheduled a frame'),cancel:()=>{},now:()=>0,reduced:()=>true});reduced.set('one','Ελληνικά and English');assert.equal(writes[0],'Ελληνικά and English');
});
test('basic markdown links only accept ordinary web URLs in the renderer',()=>{
  assert.equal(safeLink('https://example.com/reference'),'https://example.com/reference');for(const value of ['javascript:alert(1)','file:///C:/secret','https://user:pass@example.com','https://example.com/\nattack'])assert.equal(safeLink(value),null);
});

test('measured fitting shrinks an excerpt without cutting words or pretending the result is complete',()=>{
  const source='Έτοιμη η αναφορά. The full answer remains in the main application. '+('More readable words '.repeat(30));
  const result=fitExcerpt(source,260,candidate=>candidate.text.length<=75);
  assert.equal(result.shortened,true);assert.ok(result.text.length<=75);assert.ok(source.startsWith(result.text.slice(0,-1)));
  assert.deepEqual(fitExcerpt('a'.repeat(600),40,()=>true),{text:'',shortened:true});
  assert.deepEqual(fitExcerpt(source,260,()=>false),{text:'',shortened:true});
});

test('a finished rewrite shows in the pill with its original one click away',()=>{
  const base={messages:[],voice:{phase:'wake'},mic:{state:'ready'},state:'idle',interaction:{},dictation:{active:false,original:true}};
  const view=project({...base,message:'Rewrote your selection in Notepad (12 → 9 words). Ctrl+Z there undoes it.'});
  assert.equal(view.mode,'responding');assert.equal(view.fromDictation,true);assert.equal(view.rewriteDone,true);assert.match(view.text,/^Rewrote your selection/);
  assert.equal(project({...base,message:'Typed 4 words into Notepad.'}).rewriteDone,false);
  assert.equal(project({...base,dictation:{active:false,original:false},message:'Rewrote your selection in Notepad (1 word). Ctrl+Z there undoes it.'}).rewriteDone,false);
});

test('a reviewed Write draft shows the draft with one Type it in action, and only for that answer',()=>{
  const draft={id:'d1',role:'assistant',text:'Hi Anna, I will be about ten minutes late.',status:'completed'};
  const base={messages:[{id:'u1',role:'user',text:'Write a reply saying I will be late'},draft],voice:{phase:'wake'},mic:{state:'ready'},state:'idle',message:'Draft ready for Outlook. Read it, then choose Type it in. Nothing is typed or sent until you do.',dictation:{active:false,draft:{app:'Outlook',messageId:'d1'}}};
  const view=project(base);
  assert.equal(view.draftReady,true);assert.equal(view.draftApp,'Outlook');assert.equal(view.mode,'responding');assert.equal(view.text,draft.text);
  assert.equal(project({...base,dictation:{active:false,draft:{app:'Outlook',messageId:'other'}}}).draftReady,false);
  assert.equal(project({...base,dictation:{active:false,draft:null}}).draftReady,false);
  assert.equal(project({...base,messages:[base.messages[0],{...draft,status:'streaming'}]}).draftReady,false);
  assert.equal(project({...base,dictation:{active:true,draft:{app:'Outlook',messageId:'d1'}},state:'listening'}).draftReady,false);
});
test('a revised live tail keeps the words that still match instead of retyping from the start',()=>{
  const c=clock();c.reveal.set('live:1','Open Spotify and play some',{complete:false});c.drain();
  c.reveal.set('live:1','Open Spotify and play some jazz',{complete:false});c.tick();
  const writesBefore=c.writes.length;c.reveal.set('live:1','Open Spotify and play smooth jazz',{complete:false});c.tick();
  for(const w of c.writes.slice(writesBefore))assert.ok(w.text.startsWith('Open Spotify and play s'),`retyped from the start: ${w.text}`);
  c.drain();assert.equal(c.writes.at(-1).text,'Open Spotify and play smooth jazz');
});
