const test=require('node:test'),assert=require('node:assert/strict');const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');const {VoiceService}=require('../src/core/voice.cjs');
function setup(){const children=[];const service=new VoiceService({getConfig:()=>({python:'test',script:'test',language:'auto',modelCache:'test'}),retryDelays:[5,10],spawnProcess:()=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',1));};children.push(child);return child;}});return {service,children};}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('recoverable microphone failure restarts the worker while enabled',async t=>{const {service,children}=setup();t.after(()=>service.dispose());service.enable();children[0].stdout.write(JSON.stringify({type:'error',message:'device lost',recoverable:true})+'\n');await wait(30);assert.equal(children.length,2);assert.equal(children[0].killed,true);assert.equal(service.running,true);});
test('turning the microphone off cancels pending reconnection',async t=>{const {service,children}=setup();t.after(()=>service.dispose());service.enable();children[0].emit('exit',1);service.disable();await wait(30);assert.equal(children.length,1);assert.equal(service.enabled,false);});
test('missing dependencies stop retries and remain recoverable by explicit restart',async t=>{const {service,children}=setup();t.after(()=>service.dispose());service.enable();children[0].stdout.write('{"type":"error","message":"model missing","recoverable":false}\n');await wait(30);assert.equal(children.length,1);assert.equal(service.blocked,true);service.enable();assert.equal(children.length,2);});
test('heartbeat watchdog replaces a stalled audio process after the input loop starts',async t=>{const {service,children}=setup();t.after(()=>service.dispose());service.enable();packet(children[0],{type:'heartbeat'});service.checkHealth(service.lastPacket+13000);await wait(30);assert.equal(children.length,2);});
test('cold voice startup tolerates slow dependencies but restarts a worker that never opens the input loop',async t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();
  const cold=service.lastPacket;
  service.send({type:'pause'});service.checkHealth(cold+13000);
  assert.equal(children.length,1);
  assert.equal(children[0].killed,undefined);
  service.checkHealth(cold+31000);
  await wait(30);
  assert.equal(children[0].killed,true);
  assert.equal(children.length,2);
});
test('a pending startup control gets a full acknowledgement window once the input loop starts',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();
  service.send({type:'pause'});
  service.expectedControl.sentAt-=20000;
  packet(children[0],{type:'input'});
  service.checkHealth(service.lastPacket+1000);
  assert.equal(children[0].killed,undefined);
  packet(children[0],{type:'control-ack',request_id:service.expectedControl.id});
  assert.equal(service.expectedControl,null);
});
test('late worker events cannot overwrite a newly connected microphone',async t=>{const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',e=>updates.push(e));service.enable();children[0].emit('exit',1);await wait(30);children[0].stdout.write('{"type":"transcript","text":"stale"}\n');assert.equal(updates.some(e=>e.text==='stale'),false);assert.equal(service.running,true);});
function packet(child,event){child.stdout.write(JSON.stringify(event)+'\n');}
test('microphone test uses the chosen input and returns only a bounded signal result',async t=>{
  const {service,children}=setup();t.after(()=>service.dispose());
  const spawn=service.spawnProcess,argumentsSeen=[];
  service.spawnProcess=(exe,args,options)=>{argumentsSeen.push(args);return spawn(exe,args,options);};
  for(const [level,peak,overflowed,quality] of [
    [.018,.3,false,'signal'],[0,0,false,'quiet'],[.2,1,false,'clipping'],[.1,.4,true,'interrupted']
  ]){
    const detected=service.testInput('27'),child=children.at(-1);
    assert.deepEqual(argumentsSeen.at(-1).slice(-3),['--test-input','--device','27']);
    packet(child,{type:'input_test',level,peak,overflowed});
    child.emit('close',0);
    assert.deepEqual(await detected,{quality});
  }
  assert.equal(service.enabled,false);
  assert.equal(service.running,false);
  assert.deepEqual(service.diagnostics().counts,{});
});
test('microphone test rejects invalid results and cancels without restarting voice',async t=>{
  const {service,children}=setup();t.after(()=>service.dispose());
  const first=service.testInput(''),child=children[0];
  await assert.rejects(service.testInput(''),/already running/);
  packet(child,{type:'input_test',level:.5,peak:.1,overflowed:false});
  child.emit('close',0);
  await assert.rejects(first,/could not open/);
  const second=service.testInput('');
  service.disable();
  await assert.rejects(second,/cancelled/);
  assert.equal(children[1].killed,true);
  assert.equal(service.inputTest,null);
  assert.equal(service.running,false);
});
test('malformed, primitive and oversized worker lines cannot crash capture or leak their contents into diagnostics',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();const child=children[0];
  for(const line of ['', 'PRIVATE secret', 'null','42','[]','{"text":"PRIVATE secret"}','{"type":42}','"PRIVATE secret"','x'.repeat(65537)])child.stdout.write(line+'\n');
  assert.equal(service.diagnostics().counts['protocol-invalid'],9);assert.equal(JSON.stringify(service.diagnostics()).includes('PRIVATE'),false);
  packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});assert.equal(service.ready,true);assert.equal(service.running,true);
});
test('inference fallback metadata cannot report ready or disturb an ongoing capture',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',event=>updates.push(event));service.enable();beginCapture(service,children[0]);
  const readyCount=updates.filter(event=>event.type==='status'&&event.state==='ready').length,id=service.currentUtterance;
  packet(children[0],{type:'model',ready:true,inference:{device:'cpu',compute_type:'int8',quality:'standard',quality_reason:'gpu-failed'}});
  assert.equal(updates.filter(event=>event.type==='status'&&event.state==='ready').length,readyCount);assert.equal(service.currentUtterance,id);assert.equal(service.stage,'capture');
});
test('enhanced speech paths remain separate process arguments and incomplete installation cannot enable the worker',t=>{
  const launches=[],children=[];
  const config={python:'owned-python',script:'owned-worker',language:'auto',modelCache:'owned-model',qualityModel:'D:\\Talby Speech\\Ελληνικά',qualityManifest:'D:\\Talby Speech\\model.json',gpuRuntime:'D:\\Talby Speech\\runtime',gpuManifest:'D:\\Talby Speech\\gpu.json'};
  const service=new VoiceService({getConfig:()=>config,spawnProcess:(exe,args,options)=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};children.push(child);launches.push({exe,args,options});return child;}});t.after(()=>service.dispose());
  service.enable();assert.equal(launches[0].options.shell,false);assert.equal(launches[0].args[launches[0].args.indexOf('--quality-model')+1],config.qualityModel);
  assert.equal(launches[0].args[launches[0].args.indexOf('--gpu-manifest')+1],config.gpuManifest);
  service.disable();delete config.gpuManifest;service.enable();assert.equal(launches[1].args.includes('--quality-model'),false);assert.equal(launches[1].args.includes('--gpu-runtime'),false);
});
test('failed enhanced startup uses one clean CPU worker and retains a queued capture',t=>{
  const {service,children}=setup(),config=service.getConfig(),spawn=service.spawnProcess,launches=[],updates=[];
  t.after(()=>service.dispose());
  service.getConfig=()=>({...config,qualityModel:'model',qualityManifest:'model.json',gpuRuntime:'runtime',gpuManifest:'runtime.json'});
  service.spawnProcess=(file,args,options)=>{launches.push(args);return spawn(file,args,options);};
  service.on('update',event=>updates.push(event));service.enable();
  assert.equal(service.send({type:'capture'}),true);
  packet(children[0],{type:'status',state:'ready'});
  packet(children[0],{type:'error',message:'Injected startup failure',code:'model-unavailable',recoverable:false});
  assert.equal(children.length,2);assert.equal(children[0].killed,true);assert.equal(service.ready,false);
  assert.ok(launches[0].includes('--quality-model'));assert.ok(!launches[1].includes('--quality-model'));
  assert.equal(launches[1][launches[1].indexOf('--inference-device')+1],'cpu');
  packet(children[0],{type:'model',ready:true});assert.equal(service.ready,false);
  packet(children[1],{type:'status',state:'ready'});
  packet(children[1],{type:'model',ready:true,inference:{device:'cpu',compute_type:'int8',quality:'standard'}});
  assert.equal(service.ready,true);assert.equal(updates.find(event=>event.type==='inference').reason,'enhanced-startup-failed');
  assert.equal(JSON.parse(children[1].stdin.read().toString()).type,'capture');
  assert.equal(children[1].stdin.read(),null);
  service.disable();service.enable();
  assert.ok(launches[2].includes('--quality-model'));
  packet(children[2],{type:'error',message:'Permission denied',code:'microphone',recoverable:false});
  assert.equal(children.length,3);assert.equal(service.blocked,true);
});
test('GPU metadata reports the actual fallback without exposing a worker path or claiming enhanced CPU inference',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',event=>updates.push(event));service.enable();
  packet(children[0],{type:'model',ready:true,inference:{device:'cpu',compute_type:'int8',quality:'enhanced',quality_reason:'C:\\private\\detail'}});
  const cpu=updates.find(event=>event.type==='inference');assert.equal(cpu.quality,'standard');assert.equal(cpu.reason,null);assert.equal(service.ready,false);
  packet(children[0],{type:'status',state:'ready'});assert.equal(service.ready,true);
  packet(children[0],{type:'model',ready:true,inference:{device:'cuda',compute_type:'int8_float16',quality:'enhanced',quality_reason:'gpu-ready'}});
  assert.deepEqual(updates.filter(event=>event.type==='inference').at(-1),{type:'inference',device:'cuda',computeType:'int8_float16',quality:'enhanced',reason:'gpu-ready'});
});
function beginCapture(service,child,id='11111111-1111-4111-8111-111111111111:1'){
  packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});service.send({type:'capture'});
  const control=JSON.parse(child.stdin.read().toString());packet(child,{type:'capture-started',id,request_id:control.request_id});return control;
}

test('the real voice protocol turns an unexpected Arabic final into review and never submits it twice',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',e=>updates.push(e));service.enable();const child=children[0],id='11111111-1111-4111-8111-111111111111:1';beginCapture(service,child,id);
  packet(child,{type:'transcript',id,text:'اجعلي and شيء',language:'ar',original_text:'اجعلي and شيء'});
  packet(child,{type:'transcript',id,text:'اجعلي and شيء',language:'ar'});
  assert.equal(updates.filter(e=>e.type==='transcript').length,0);const review=updates.find(e=>e.type==='review');assert.equal(review.review_reason,'language-conflict');assert.equal(review.original_text,'اجعلي and شيء');assert.equal(updates.filter(e=>e.type==='review').length,1);
});

test('follow-up capture requires its own acknowledgement and cannot deliver after cancellation',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',e=>updates.push(e));service.enable();const child=children[0];packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});
  assert.equal(service.send({type:'followup',seconds:90}),false);assert.equal(service.send({type:'followup',seconds:3}),true);const control=JSON.parse(child.stdin.read().toString()),id='11111111-1111-4111-8111-111111111111:900';packet(child,{type:'capture-started',id,request_id:control.request_id});assert.equal(service.currentUtterance,id);
  service.send({type:'cancel'});packet(child,{type:'transcript',id,language:'en',text:'Set a timer for five minutes'});assert.equal(updates.some(e=>e.type==='transcript'),false);
});

test('empty-wake recovery resumes only the current inference and cannot replay cancelled audio',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const received=[];service.on('update',event=>received.push(event));service.enable();const child=children[0],id='11111111-1111-4111-8111-111111111111:29';packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});packet(child,{type:'wake',id});packet(child,{type:'processing',id});
  packet(child,{type:'capture-resumed',id:'11111111-1111-4111-8111-111111111111:28',reason:'awaiting-command'});assert.equal(service.stage,'transcribing');
  packet(child,{type:'capture-resumed',id,reason:'awaiting-command'});assert.equal(service.stage,'capture');assert.equal(service.currentUtterance,id);assert.equal(service.captureActive,true);assert.equal(child.stdin.read(),null);
  packet(child,{type:'capture-resumed',id,reason:'awaiting-command'});assert.equal(received.filter(e=>e.type==='capture-resumed').length,1);
  service.send({type:'cancel'});packet(child,{type:'capture-resumed',id,reason:'awaiting-command'});packet(child,{type:'transcript',id,text:'Stale command'});assert.equal(service.captureActive,false);assert.equal(service.currentUtterance,null);assert.equal(received.some(e=>e.text==='Stale command'),false);
});
test('capture waits for both microphone and model readiness and repeated clicks start only once',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',e=>updates.push(e));service.enable();service.send({type:'capture'});service.send({type:'capture'});
  assert.equal(service.ready,false);assert.equal(children[0].stdin.read(),null);
  packet(children[0],{type:'status',state:'ready'});assert.equal(service.ready,false);assert.equal(updates.some(e=>e.state==='ready'),false);
  packet(children[0],{type:'model',ready:true});assert.equal(service.ready,true);const control=JSON.parse(children[0].stdin.read().toString());assert.equal(control.type,'capture');assert.match(control.request_id,/^[a-f0-9-]{36}$/);service.send({type:'capture'});assert.equal(children[0].stdin.read(),null);
});
test('stable utterance identifiers prevent repeated transcript or review delivery',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const updates=[];service.on('update',e=>updates.push(e));service.enable();const event={type:'transcript',id:'11111111-1111-4111-8111-111111111111:3',text:'Set a timer for 23 minutes'};beginCapture(service,children[0],event.id);
  packet(children[0],event);packet(children[0],event);packet(children[0],{...event,type:'review'});packet(children[0],{...event,id:'invalid'});
  assert.equal(updates.filter(e=>['transcript','review'].includes(e.type)).length,1);
});
test('a transcription deadline restarts a hung inference even while heartbeats continue',async t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();beginCapture(service,children[0]);packet(children[0],{type:'processing',id:service.currentUtterance});service.lastPacket=service.stageStarted+45001;service.checkHealth(service.stageStarted+45001);await wait(30);assert.equal(children[0].killed,true);assert.equal(children.length,2);
});
test('cancelling during preparation removes a queued capture before the model becomes ready',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();service.send({type:'capture'});service.send({type:'cancel'});packet(children[0],{type:'status',state:'ready'});packet(children[0],{type:'model',ready:true});const control=JSON.parse(children[0].stdin.read().toString());assert.equal(control.type,'cancel');assert.match(control.request_id,/^[a-f0-9-]{36}$/);assert.equal(service.captureActive,false);
});
test('a blocked runtime cannot queue a capture that will never become ready',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();packet(children[0],{type:'error',message:'Microphone access is blocked.',recoverable:false});assert.equal(service.send({type:'capture'}),false);assert.equal(service.capturePending,false);
});
test('cancelled same-worker results and stale control acknowledgements cannot reactivate old speech',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const received=[];service.on('update',e=>received.push(e));service.enable();const child=children[0],old='11111111-1111-4111-8111-111111111111:1';
  const first=beginCapture(service,child,old);service.send({type:'cancel'});const cancel=JSON.parse(child.stdin.read().toString());
  packet(child,{type:'transcript',id:old,text:'Old command'});packet(child,{type:'wake',id:old});packet(child,{type:'capture-started',id:old,request_id:first.request_id});
  assert.equal(received.some(e=>e.type==='transcript'),false);assert.equal(service.currentUtterance,null);
  service.send({type:'capture'});const next=JSON.parse(child.stdin.read().toString());packet(child,{type:'control-ack',request_id:cancel.request_id});assert.equal(service.expectedControl.id,next.request_id);
  const id='11111111-1111-4111-8111-111111111111:3';packet(child,{type:'capture-started',id,request_id:next.request_id});packet(child,{type:'transcript',id:old,text:'Old command'});packet(child,{type:'transcript',id,text:'New command'});
  assert.deepEqual(received.filter(e=>e.type==='transcript').map(e=>e.text),['New command']);
});
test('an unacknowledged control reconnects even when the worker still emits heartbeats',async t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();beginCapture(service,children[0]);service.send({type:'cancel'});const deadline=service.expectedControl.sentAt+10001;service.lastPacket=deadline;service.checkHealth(deadline);await wait(30);assert.equal(children[0].killed,true);assert.equal(children.length,2);
});
test('a model that never becomes ready stops retrying after the warmup deadline',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());service.enable();packet(children[0],{type:'status',state:'ready'});const deadline=service.warmupStarted+90001;service.lastPacket=deadline;service.checkHealth(deadline);assert.equal(service.blocked,true);assert.equal(service.running,false);assert.equal(children.length,1);
});
test('ASCII-escaped Greek transcripts survive the Windows worker pipe without losing negations',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());const received=[];service.on('update',e=>received.push(e));service.enable();const id='11111111-1111-4111-8111-111111111111:12';beginCapture(service,children[0],id);
  const text='Μην ανοίξεις το GitHub. '+ 'Θέλω περισσότερο χρόνο. '.repeat(160);const wire=JSON.stringify({type:'transcript',id,text}).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));assert.ok(wire.length>16000&&wire.length<65536);children[0].stdout.write(wire+'\n');assert.equal(received.find(e=>e.type==='transcript')?.text,text);
});
