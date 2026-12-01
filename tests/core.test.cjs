const test=require('node:test');const assert=require('node:assert/strict');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');const {TaskRuntime,pillBounds}=require('../src/core/runtime.cjs');
test('Greek and English local commands route without an AI provider',()=>{
  assert.deepEqual(parseIntent('Άνοιξε αριθμομηχανή'),{type:'app',target:'calculator'});
  assert.deepEqual(parseIntent('Hey Talby, open YouTube Analytics'),{type:'website',target:'youtube analytics',url:'https://studio.youtube.com/'});
  assert.deepEqual(parseIntent('Χρονόμετρο για 5 λεπτά'),{type:'timer',seconds:300});
  assert.deepEqual(parseIntent('Set a timer for 1.5 hours'),{type:'timer',seconds:5400});
  assert.deepEqual(parseIntent('Set a timer for 0,5 minutes'),{type:'timer',seconds:30});
  assert.deepEqual(parseIntent('Set a timer for five minutes.'),{type:'timer',seconds:300});
  assert.deepEqual(parseIntent('Χρονόμετρο για είκοσι πέντε λεπτά'),{type:'timer',seconds:1500});
  assert.deepEqual(parseIntent('Set a timer for one and a half hours'),{type:'timer',seconds:5400});
});
test('timer boundaries and missing durations require clarification',()=>{
  for(const text of ['set timer','set timer for 0 seconds','set timer for -5 minutes','set timer for 90000 seconds'])assert.equal(parseIntent(text).type,'clarify');
  assert.equal(parseIntent('set timer for 24 hours').seconds,86400);
});
test('natural timer requests execute locally while explanations and negations remain questions',()=>{
  for(const text of ['I want a timer of 23 minutes.','I need a timer for twenty three minutes','I would like a timer for 23 minutes',"I'd like a timer of 23 minutes",'I want you to set a timer for 23 minutes','I want to set a timer for 23 minutes','Θέλω ένα χρονόμετρο για είκοσι τρία λεπτά','Χρειάζομαι χρονόμετρο 23 λεπτών','Βάλε μου ένα χρονόμετρο για 23 λεπτά'])assert.deepEqual(parseIntent(text),{type:'timer',seconds:1380},text);
  for(const text of ['Explain why I want a timer of 23 minutes','I want to know how a timer of 23 minutes works','I don’t want a timer of 23 minutes','Do not set a timer for 23 minutes','Why would I want a timer of 23 minutes?'])assert.equal(parseIntent(text).type,'ai',text);
});
test('shell commands and unknown URLs cannot become executable actions',()=>{
  for(const text of ['open __proto__','open constructor','open calc.exe & format C:','open javascript:alert(1)','open https://evil.test','open file:///C:/Windows'])assert.equal(parseIntent(text).type,'clarify');
  assert.throws(()=>validatePlanStep({type:'website',target:'https://evil.test'}));
  // A real address the person types opens over https; an AI plan can never propose one.
  assert.deepEqual(parseIntent('open github.com'),{type:'address',host:'github.com',url:'https://github.com/'});
  assert.equal(parseIntent('open http://github.com/talby').url,'https://github.com/talby');
  for(const text of ['open notes.md','open 192.168.1.1','open user@github.com','open xn--pple-43d.com','open github.com:8080'])assert.notEqual(parseIntent(text).type,'address',text);
  assert.throws(()=>validatePlanStep({type:'address',host:'evil.com',url:'https://github.com/'}));
  assert.equal(require('../src/core/agent-plan.cjs').parseProposal({steps:[{type:'address',host:'github.com',url:'https://github.com/'}]}),null);
  assert.throws(()=>validatePlanStep({type:'app',target:'__proto__'}));
  assert.throws(()=>validatePlanStep({type:'timer',seconds:Infinity}));
  assert.throws(()=>parseIntent('x'.repeat(8001)));
});
test('pill stays centered 12px below the selected work area on offset displays',()=>{
  assert.deepEqual(pillBounds({workArea:{x:-1920,y:32,width:1920,height:1048}}),{x:-1006,y:44,width:92,height:44});
  const bounds=pillBounds({workArea:{x:0,y:0,width:360,height:640}},{mode:'responding',width:444,height:220});assert.equal(bounds.width,336);assert.equal(bounds.x,12);assert.equal(bounds.y,12);
});
test('runtime prevents overlap and exposes failure without false success',async()=>{
  const runtime=new TaskRuntime();let finish;const work=runtime.run(()=>new Promise(resolve=>finish=resolve));
  await assert.rejects(runtime.run(async()=>({message:'wrong'})),/already running/);finish({message:'done'});await work;assert.equal(runtime.state,'success');
  await assert.rejects(runtime.run(async()=>{throw new Error('service unavailable');}),/service unavailable/);assert.equal(runtime.state,'error');
});
test('cancellation blocks late success and releases the next task',async()=>{
  const runtime=new TaskRuntime();let finish;const work=runtime.run(()=>new Promise(resolve=>finish=resolve));runtime.cancel();finish({message:'late result'});await assert.rejects(work,/cancelled/);assert.equal(runtime.state,'idle');await runtime.run(async()=>({message:'next task'}));assert.equal(runtime.state,'success');
});
test('notes preserve original content but remove the wake phrase',()=>{assert.deepEqual(parseIntent('Hey Talby, save note Remember the review'),{type:'note',text:'Remember the review'});assert.equal(parseIntent('save note ').type,'clarify');});
test('all advertised commands and Greek examples resolve to implemented local tools',()=>{for(const command of require('../src/ui/commands.json')){const expected=command.id==='reminder'?'timer':command.id;assert.equal(parseIntent(command.example).type,expected,command.example);assert.equal(parseIntent(command.greek).type,expected,command.greek);}});
test('notes and questions mentioning timers cannot accidentally trigger actions',()=>{assert.deepEqual(parseIntent('Save note set a timer for five minutes'),{type:'note',text:'set a timer for five minutes'});assert.equal(parseIntent('Explain how a timer for five minutes works').type,'ai');assert.equal(parseLocalPlan('Save note milk and open calculator'),null);assert.equal(parseLocalPlan('Remind me in five minutes to rest and open calculator'),null);});
test('compound durations, reminders and polite commands retain their meaning',()=>{assert.deepEqual(parseIntent('Please set a timer for one hour and twenty minutes'),{type:'timer',seconds:4800});assert.deepEqual(parseIntent('Remind me in five minutes to set a timer for one hour'),{type:'timer',seconds:300,label:'set a timer for one hour'});assert.deepEqual(parseIntent('Υπενθύμισε σε ένα λεπτό να πιω νερό'),{type:'timer',seconds:60,label:'πιω νερό'});assert.equal(parseIntent('Μπορείς να ανοίξεις την αριθμομηχανή').target,'calculator');assert.equal(parseIntent('Can you please open calculator').target,'calculator');});
const {parseLocalPlan,runPlan}=require('../src/core/plans.cjs');
test('multi-step local requests retain a bounded, validated action list',()=>{assert.deepEqual(parseLocalPlan('Open calculator and set a timer for 5 minutes'),[{type:'app',target:'calculator'},{type:'timer',seconds:300}]);assert.equal(parseLocalPlan('Research climate change and compare results'),null);assert.throws(()=>parseLocalPlan(Array(7).fill('open calculator').join(' and ')),/six/);});
test('plans report partial completion and never run or retry later actions',async()=>{const actions=[];const result=await runPlan([{type:'timer',seconds:5},{type:'app',target:'calculator'},{type:'website',target:'youtube'}],async step=>{actions.push(step.type);if(step.type==='app')throw new Error('app unavailable');return {message:'timer created'};},new AbortController().signal);assert.deepEqual(actions,['timer','app']);assert.equal(result.completed.length,1);assert.equal(result.failedStep,2);assert.equal(result.error,'app unavailable');});
test('all plan steps are validated before the first side effect',async()=>{let called=false;await assert.rejects(runPlan([{type:'timer',seconds:3},{type:'shell',command:'unsafe'}],async()=>called=true),/supported tools/);assert.equal(called,false);});
