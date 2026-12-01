'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {appendMessage,interactionView,setQuestion,restoreQuestion,resolveSplit}=require('../src/core/interaction.cjs');
const {parseIntent}=require('../src/core/intent.cjs');const {TaskRuntime}=require('../src/core/runtime.cjs');
const {needsLanguageReview}=require('../src/core/speech-policy.cjs');const {readAnswerStream}=require('../src/core/answer-stream.cjs');
const chat=()=>({id:'conversation-one',messages:[]});
const windows=()=>[{id:'cap-left',index:4,title:'Chrome',app:'chrome',mode:'manage',expiresAt:Date.now()+60000},{id:'cap-right',index:7,title:'Notepad',app:'notepad',mode:'manage',expiresAt:Date.now()+60000}];
test('the screenshot split request becomes a structured local question and answers resolve only authorized windows',()=>{
  const intent=parseIntent('I want you to split my screen in half.');assert.equal(intent.type,'clarify');assert.equal(intent.clarification.kind,'desktop-split');
  for(const text of ['Split my screen in two','Split my screen into two and keep my current task on the left','Χώρισε την οθόνη στα δύο','Χώρησε την οθόνη στα δύο'])assert.equal(parseIntent(text).clarification.kind,'desktop-split');
  const pending={slots:{}};assert.deepEqual(resolveSplit(pending,'Chrome and Notepad',windows()).intent,{type:'desktop-split',left:4,right:7});
  assert.equal(resolveSplit(pending,'Google Analytics',windows()).intent,undefined);
  const duplicate=[...windows(),{...windows()[0],id:'other',index:9}];assert.equal(resolveSplit(pending,'Chrome and Notepad',duplicate).intent,undefined);
  assert.equal(resolveSplit(pending,'Chrome and Notepad',windows().map(w=>({...w,mode:'observe'}))).intent,undefined);
});
test('a current-left clarification binds the exact capability; restart and replacement require fresh choices',()=>{
  const c=chat(),pending=setQuestion(c,{scope:'local',taskId:'original',kind:'desktop-split',question:'Which window on the right?',slots:{left:{id:'cap-left',index:4}}});
  assert.deepEqual(resolveSplit(pending,'Notepad',windows()).intent,{type:'desktop-split',left:4,right:7});
  const replaced=windows();replaced[0].id='replacement';assert.equal(resolveSplit(pending,'Notepad',replaced).intent,undefined);
  const restored=restoreQuestion(JSON.parse(JSON.stringify(pending)),c.id);assert.equal(restored.question,pending.question);assert.deepEqual(restored.slots,{});assert.equal(resolveSplit(restored,'Notepad',windows()).intent,undefined);
});
test('every named split request from the latest screenshot is locally routed; yes cannot pretend unconnected apps were arranged',()=>{
  for(const text of ['Split my screen between PowerPoint and Chrome.','I want you to split my screen between Spotify and Chrome.','Hey, split my screen in Chrome on the one side and on the other side I want Microsoft.']){
    const intent=parseIntent(text);assert.equal(intent.type,'clarify');assert.equal(intent.clarification.kind,'desktop-split');assert.ok(intent.clarification.requested);
  }
  const requested=parseIntent('Split my screen between PowerPoint and Chrome.').clarification.requested,pending={slots:{requested}};
  const available=[{...windows()[0],app:'POWERPNT',title:'Presentation - PowerPoint'},{...windows()[1],app:'chrome',title:'New Tab - Chrome'}];
  assert.deepEqual(resolveSplit(pending,'',available).intent,{type:'desktop-split',left:4,right:7});
  assert.equal(resolveSplit(pending,'yes',[]).intent,undefined);assert.equal(resolveSplit(pending,'υεσ',[]).needsWindowAccess,true);
  const restored=restoreQuestion({...setQuestion(chat(),{scope:'local',taskId:'task',kind:'desktop-split',question:'Connect windows',slots:{requested}})},'conversation-one');assert.deepEqual(restored.slots,{requested});
  for(const text of ['Do not split my screen between Spotify and Chrome','Explain how to split my screen between Spotify and Chrome','Save note Split my screen between Spotify and Chrome'])assert.notEqual(parseIntent(text).clarification?.kind,'desktop-split');
});
test('canonical identities survive view reconstruction and pending questions cannot cross profiles',()=>{
  const c=chat();const a=appendMessage(c,{role:'user',text:'Split my screen',taskId:'same'}),b=appendMessage(c,{role:'assistant',text:'Which windows?',kind:'clarification',taskId:'same'});
  setQuestion(c,{scope:'local',taskId:'same',kind:'desktop-split',question:b.text});
  const view=interactionView(c,'local');assert.deepEqual(view.recent.map(m=>m.id),[a.id,b.id]);assert.equal(view.pending.taskId,'same');assert.equal(a.sequence+1,b.sequence);assert.equal(b.contentType,'clarification');assert.equal(interactionView(c,'account:other').pending,null);assert.equal(interactionView(c,'local').recent.at(-1).id,b.id);
});
test('asking for clarification remains waiting instead of reporting task success',async()=>{
  const runtime=new TaskRuntime();await runtime.run(async()=>({message:'Which window?',awaitingClarification:true}));assert.equal(runtime.state,'waiting');assert.equal(runtime.taskSnapshot().status,'waiting');assert.equal(runtime.controller,null);
});
test('unexpected Arabic is reviewable, selected Arabic is supported, and Greek-English code switching stays original',()=>{
  assert.equal(needsLanguageReview({language:'ar',text:'اجعلي and شيء'},['el','en']),true);
  assert.equal(needsLanguageReview({language:'ar',text:'افتح النافذة'},['el','en','ar']),false);
  assert.equal(needsLanguageReview({language:'el',text:'Άνοιξε το Google Analytics και το Chrome'},['el','en']),false);
  assert.equal(needsLanguageReview({language:'en',text:'مرحبا بالعالم'},['el','en']),true);
});
test('streaming preserves Greek across byte boundaries and requires real completion',async()=>{
  const frames=['data: '+JSON.stringify({choices:[{delta:{role:'assistant',content:null}}]})+'\n\n','data: '+JSON.stringify({choices:[{delta:{content:'Γεια '}}]})+'\n\n','data: '+JSON.stringify({choices:[{delta:{content:'Talby'},finish_reason:'stop'}]})+'\n\n','data: [DONE]\n\n'];
  const bytes=Buffer.from(frames.join('')),updates=[];
  const body=new ReadableStream({start(controller){for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));controller.close();}});
  assert.equal(await readAnswerStream(body,{onText:text=>updates.push(text)}),'Γεια Talby');assert.deepEqual(updates,['Γεια ','Γεια Talby']);
  const interrupted=new ReadableStream({start(c){c.enqueue(Buffer.from(frames[1]));c.close();}});await assert.rejects(readAnswerStream(interrupted),/interrupted/);
});

test('actual Greek wake transcript with a separated compound noun still reaches the timer without rewriting text',()=>{const text='Θέλω ένα χρονό μέτρο για 23 λεπτά.';assert.equal(parseIntent(text).seconds,1380);assert.equal(text,'Θέλω ένα χρονό μέτρο για 23 λεπτά.');for(const sample of ['Μην βάλεις ένα χρονό μέτρο για 23 λεπτά','Save note Θέλω ένα χρονό μέτρο για 23 λεπτά'])assert.notEqual(parseIntent(sample).type,'timer');});
