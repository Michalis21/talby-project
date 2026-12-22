'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const {NaturalVoice,VOICES,voiceNamed}=require('../src/core/natural-voice.cjs');
const {parseSpeechCommand,runSpeech,genderOf,pickVoice}=require('../src/core/speech-output.cjs');
const root=path.join(__dirname,'..'),tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));

// A stand-in for audio/natural_voice.py: answers each request with the given pieces.
function rig({pieces=t=>[t],ready=true,installed=()=>true,played=()=>({started:true}),...options}={}){
  const plays=[],sent=[],children=[];let silenced=0;
  const spawnProcess=()=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.killed=false;child.kill=()=>{if(!child.killed){child.killed=true;setImmediate(()=>child.emit('close',0));}};
    child.say=packet=>child.stdout.emit('data',JSON.stringify(packet)+'\n');
    child.stdin={on(){},end(){},write(line){const p=JSON.parse(line);sent.push(p);if(p.text)setImmediate(()=>{pieces(p.text).forEach((text,index)=>child.say({id:p.id,index,text,rate:44100,gap:.1,pcm:'AAA='}));if(!child.hold)child.say({id:p.id,done:true,cancelled:false});});}};
    children.push(child);if(ready)setImmediate(()=>child.say({event:'ready',voices:10,ms:400}));else setImmediate(()=>child.emit('close',1));return child;};
  const voice=new NaturalVoice({python:'python',script:'natural_voice.py',model:'m',ready:installed,play:async p=>{plays.push(p);return played(p);},silence:()=>{silenced++;},spawnProcess,...options});
  return {voice,plays,sent,children,get silenced(){return silenced;}};
}

test('a reply is spoken piece by piece, and a short one said before starts without being made again',async()=>{
  const r=rig({pieces:t=>t.split('|')});
  assert.equal((await r.voice.speak({text:'Timer set.|It ends at ten.',voice:'Coral'})).started,true);await tick(5);
  assert.deepEqual(r.plays.map(p=>p.last?'last':p.text),['Timer set.','It ends at ten.','last']);
  await r.voice.speak({text:'Timer set.|It ends at ten.',voice:'Coral'});
  assert.equal(r.sent.filter(p=>p.text).length,1,'made once');assert.equal(r.plays.length,6);assert.notEqual(r.plays[3].id,r.plays[0].id);
  await r.voice.speak({text:'Timer set.|It ends at ten.',voice:'Finn'});assert.equal(r.sent.filter(p=>p.text).length,2,'another voice is another sound');
  r.voice.close();
});

test('stopping silences at once, tells the worker, and lets nothing late through',async()=>{
  const r=rig();await r.voice.warm();r.children[0].hold=true;
  assert.equal((await r.voice.speak({text:'A long story.',voice:'Reef'})).started,true);
  const id=r.sent.at(-1).id,before=r.plays.length,quiet=r.silenced;
  assert.equal(r.voice.stop(),true);assert.equal(r.silenced,quiet+1);assert.deepEqual(r.sent.at(-1),{cancel:id});
  r.children[0].say({id,index:1,text:'late',rate:44100,gap:0,pcm:'AAA='});await tick();
  assert.equal(r.plays.length,before);assert.equal(r.voice.stop(),false,'nothing left to stop');r.voice.close();
});

test('a newer reply replaces an older one without waking the Windows voice',async()=>{
  const r=rig({ready:true});const first=r.voice.speak({text:'One.',voice:'Coral'}),second=r.voice.speak({text:'Two.',voice:'Coral'});
  assert.deepEqual([await first,(await second).started],[{started:false,replaced:true},true]);assert.ok(!r.plays.some(p=>p.text==='One.'));r.voice.close();
});

test('when it cannot start, Windows is asked to speak; after three failures it stops trying',async()=>{
  const r=rig({ready:false});
  for(let i=0;i<3;i++){assert.equal(r.voice.usable(),true);const said=await r.voice.speak({text:'Hello.',voice:'Coral'});assert.equal(said.started,false);assert.ok(!said.replaced);}
  assert.equal(r.voice.usable(),false);assert.deepEqual(r.voice.voices(),[]);assert.equal(r.children.length,3);
  const mute=rig({played:()=>({started:false})});assert.equal((await mute.voice.speak({text:'Hi.',voice:'Coral'})).started,false,'no working speaker is not a spoken reply');mute.voice.close();
  const slow=rig({pieces:()=>[],firstSoundMs:20});await slow.voice.warm();slow.children[0].hold=true;assert.equal((await slow.voice.speak({text:'Hi.',voice:'Coral'})).started,false);slow.voice.close();
  assert.equal((await rig({installed:()=>false}).voice.speak({text:'Hi.',voice:'Coral'})).started,false);
});

test('a voice that dies halfway hands over exactly the unsaid words',async()=>{
  const r=rig({pieces:()=>['I found three windows.']});await r.voice.warm();r.children[0].hold=true;let rest=null;
  await r.voice.speak({text:'I found  three windows. The first is Chrome, 100% sure.',voice:'Coral',onBroken:t=>{rest=t;}});
  r.children[0].emit('close',1);assert.equal(rest,'The first is Chrome, 100% sure.');
});

test('an idle voice gives its memory back and returns by itself',async()=>{
  const r=rig({idleMs:15});await r.voice.speak({text:'Hi.',voice:'Coral'});r.voice.stop();await tick(40);
  assert.equal(r.children[0].killed,true);assert.equal((await r.voice.speak({text:'Hello again.',voice:'Coral'})).started,true);assert.equal(r.children.length,2);assert.equal(r.voice.failures,0);r.voice.close();
});

test('people can ask for it, and for the Windows voice back, in their own words',()=>{
  for(const t of ['Use a natural voice','Can you sound more human?','sound less robotic','Speak more naturally','use a better voice please','Get a more natural voice','talk like a real person'])assert.deepEqual(parseSpeechCommand(t),{type:'speak',op:'voice',natural:true},t);
  for(const t of ['Use the Windows voice','go back to the old voice','switch back to your normal voice'])assert.deepEqual(parseSpeechCommand(t),{type:'speak',op:'voice',system:true},t);
  // The whole path the app takes, not only the parser: the registry once refused these as unknown fields.
  const {validateAction,actionReview}=require('../src/core/action-registry.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
  for(const t of ['Use a natural voice.','Use the Windows voice.','Use a male voice','Use a different voice']){const action=interpretRequest(t);assert.deepEqual(validateAction(action),action,t);assert.ok(actionReview(action),t);}
  assert.deepEqual(parseSpeechCommand('use the Coral voice'),{type:'speak',op:'voice',name:'coral'});
  for(const t of ['open voice recorder','talk like a pirate','what is a natural voice'])assert.notEqual(parseSpeechCommand(t)?.natural,true,t);
});

test('choosing it downloads once, then switches; the Windows voice stays one sentence away',async()=>{
  let saved={speechVoice:''},asked=0,own=[];const windows=[{name:'Microsoft Zira',lang:'en-US',default:true}];
  const engine={voices:async()=>[...own,...windows],speak:async()=>({started:true}),stop:async()=>false,getNatural:()=>({megabytes:129,already:asked++>0})},save=async p=>(saved={...saved,...p});
  const ask=text=>runSpeech(parseSpeechCommand(text),{engine,settings:saved,save,lastAnswer:'Hello'});
  assert.match((await ask('Use a natural voice')).message,/129 MB, once/);assert.match((await ask('Use a natural voice')).message,/still downloading/);assert.equal(saved.speechVoice,'');
  own=VOICES.map(v=>({...v,lang:'en-US',natural:true,default:false}));
  await ask('Use a natural voice');assert.equal(saved.speechVoice,'Finn');
  await ask('Use a female voice');assert.equal(saved.speechVoice,'Coral');await ask('Change your voice');assert.equal(saved.speechVoice,'Marina');
  await ask('Use the Windows voice');assert.equal(saved.speechVoice,'Microsoft Zira');
  assert.equal(pickVoice(await engine.voices(),{lang:'en',preferred:''}).name,'Microsoft Zira','installing it alone never changes the voice');
  assert.equal(genderOf(own[0]),'male');assert.equal(voiceNamed('Microsoft Zira'),null);
});

test('the download is pinned, ships with the app, and its licence is on record',()=>{
  const file=fs.readFileSync(path.join(root,'audio','voice-natural-manifest.json')),pin=/MANIFEST_SHA256 = "([a-f0-9]{64})"/.exec(fs.readFileSync(path.join(root,'audio','install_voice.py'),'utf8'))[1];
  assert.equal(crypto.createHash('sha256').update(file).digest('hex'),pin);
  assert.ok(require('../package.json').build.extraResources.some(r=>r.from==='audio'&&r.filter.includes('voice-natural-manifest.json')));
  assert.match(fs.readFileSync(path.join(root,'docs','release','LEGAL_AND_LICENSING_REGISTER.md'),'utf8'),/Supertonic 3/);
});

// The real player with a stand-in sound card whose clock the test controls.
function player(){
  const nodes=[];let context;
  class AudioContext{constructor(){context=this;this.currentTime=1;this.state='running';this.destination={};}resume(){this.state='running';}suspend(){this.state='suspended';}
    createGain(){return {gain:{value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
    createBuffer(_c,length,rate){return {duration:length/rate,getChannelData:()=>new Float32Array(length)};}
    createBufferSource(){const n={connect(){},start(at){this.at=at;},stop(at){this.stopped=at;}};nodes.push(n);return n;}
    createConstantSource(){const n={offset:{value:1},connect(){},start(){},stop:at=>{let tries=0;const look=()=>{if(this.currentTime>=at-.002)n.onended?.();else if(!this.dead&&++tries<100)setTimeout(look,2);};look();}};return n;}}
  const window={},sandbox={window,AudioContext,atob,setTimeout,clearTimeout,performance,Uint8Array,Int16Array,Promise};
  vm.runInNewContext(fs.readFileSync(path.join(root,'src','ui','speech-out.js'),'utf8'),sandbox);
  return {speech:window.talbySpeech,nodes,get context(){return context;}};
}
const second=Buffer.alloc(44100*2).toString('base64');

test('the player joins pieces on the sound card clock and says it started only when it is heard',async()=>{
  const p=player();let heard=null;const first=p.speech.play({id:1,index:0,rate:44100,text:'One two.',gap:.2,pcm:second}).then(r=>{heard=r.started;});
  await tick(20);assert.equal(heard,null,'queued is not heard');p.context.currentTime=1.01;await first;assert.equal(heard,true);
  p.speech.play({id:1,index:1,rate:44100,text:'Three.',gap:0,pcm:second});
  assert.ok(Math.abs(p.nodes[1].at-(p.nodes[0].at+1.2))<1e-9,'exactly one gap later');
  p.speech.play({id:1,last:true});assert.equal(p.speech.speaking(),true);let quiet=false;const over=p.speech.ended().then(()=>{quiet=true;});p.nodes[0].onended();await tick(5);assert.equal(quiet,false,'still speaking');p.nodes[1].onended();assert.equal(p.speech.speaking(),false);await over;
});

test('stopping the player fades within 15 ms and a dead sound card is reported',async()=>{
  const p=player(),playing=p.speech.play({id:1,index:0,rate:44100,text:'Hi.',gap:0,pcm:second});assert.equal(p.speech.stop(),true);
  assert.ok(p.nodes[0].stopped-p.context.currentTime<=.0151);assert.equal((await playing).started,false);assert.equal(p.speech.stop(),false);
  p.context.dead=true;const dead=player(),silent=dead.speech.play({id:2,index:0,rate:44100,text:'Hi.',gap:0,pcm:second});dead.context.dead=true;assert.equal((await silent).started,false);
});

test('the reply to the sentence being spoken goes ahead of common words, and a wrong guess is given up',async()=>{
  const r=rig();await r.voice.warm();const child=r.children[0],made=p=>child.say({id:p.id,index:0,text:p.text,rate:44100,gap:.1,pcm:'AAA='}),done=(p,cancelled=false)=>child.say({id:p.id,done:true,cancelled});
  // This stand-in answers only when told to, like a voice that needs a while.
  child.stdin.write=line=>{r.sent.push(JSON.parse(line));};
  const last=()=>r.sent.filter(p=>p.text).at(-1),stopped=id=>r.sent.some(p=>p.cancel===id);
  r.voice.prepare(['Done.','Okay.'],{voice:'Coral'});const word=last();assert.equal(word.text,'Done.');
  r.voice.prepare(['It is 3.'],{voice:'Coral',guess:true});assert.ok(stopped(word.id),'the common word steps aside at once');
  made(word);done(word,true);const three=last();assert.equal(three.text,'It is 3.');assert.equal(r.voice.kept.size,0,'half a word is never kept');
  r.voice.prepare(['It is 3.'],{voice:'Coral',guess:true});assert.ok(!stopped(three.id),'the same guess goes on');
  r.voice.prepare(['It is 30.'],{voice:'Coral',guess:true});assert.ok(stopped(three.id));
  r.voice.prepare(['It is 3.'],{voice:'Coral',guess:true});r.voice.prepare(['It is 30.'],{voice:'Coral',guess:true});
  done(three,true);const thirty=last();assert.equal(thirty.text,'It is 30.');
  const spoke=r.voice.speak({text:'It is 30.',voice:'Coral'});await tick();assert.ok(!stopped(thirty.id),'the reply that is needed is not made again');
  made(thirty);done(thirty);assert.equal((await spoke).started,true);assert.equal(r.plays[0].text,'It is 30.');
  await tick(5);const next=last();assert.equal(next.text,'Okay.');
  const other=r.voice.speak({text:'Opened Notes.',voice:'Coral'});await tick();assert.ok(stopped(next.id),'a real reply does not wait for a common word');
  const reply=last();assert.equal(reply.text,'Opened Notes.');done(next,true);made(reply);done(reply);assert.equal((await other).started,true);
  assert.deepEqual(r.voice.making&&[last().text],['Done.'],'the word that stepped aside is made later');assert.ok(!r.voice.wanted.some(w=>w.guess),'wrong guesses are gone');r.voice.close();
});

test('words said often are ready before they are needed, one at a time and never ahead of a reply',async()=>{
  const r=rig();await r.voice.warm();r.voice.prepare(['Done.','Okay.'],{voice:'Coral',rate:1});
  assert.equal(r.sent.length,1,'one at a time');await tick(10);assert.deepEqual(r.sent.map(p=>p.text),['Done.','Okay.']);assert.equal(r.plays.length,0,'made in silence');
  assert.equal((await r.voice.speak({text:'Done.',voice:'Coral'})).started,true);assert.equal(r.sent.length,2,'nothing left to make');
  r.voice.prepare(['Done.','Okay.'],{voice:'Coral',rate:1});await tick(5);assert.equal(r.sent.length,2);
  r.voice.prepare(['It is 30.'],{voice:'Coral',rate:1});assert.equal((await r.voice.speak({text:'It is 30.',voice:'Coral'})).started,true);assert.equal(r.sent.length,3,'a reply already being made is not made twice');
  r.children[0].hold=true;r.voice.prepare(['It is 31.'],{voice:'Coral',rate:1});const lost=r.voice.speak({text:'It is 31.',voice:'Coral'});r.children[0].emit('close',1);await Promise.race([lost,tick(500).then(()=>assert.fail('stuck'))]);r.voice.close();
});

test('an open reply keeps going sentence by sentence and ends only when told',async()=>{
  const r=rig();await r.voice.speak({text:'First one.',voice:'Coral',open:true});await tick(5);
  assert.deepEqual(r.plays.map(p=>p.last||p.text),['First one.'],'still open');
  assert.equal(r.voice.append('Second one.'),true);r.voice.end();await tick(5);
  assert.deepEqual(r.plays.map(p=>p.last||p.text),['First one.','Second one.',true]);assert.equal(new Set(r.plays.map(p=>p.id)).size,1,'one reply');
  assert.equal(r.voice.append('Too late.'),false);
  await r.voice.speak({text:'First one.',voice:'Coral',open:true});await tick(5);r.voice.end();await tick();assert.equal(r.plays.at(-1).last,true,'ends at once when everything was made');r.voice.close();
});
