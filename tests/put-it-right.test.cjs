'use strict';
// CAT-A371 and CAT-A372: "The sound isn't working" is looked into and put right, and "How do I get to the airport?" opens the way there.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runSystemAction,validateSystemStep,describeControl}=require('../src/core/system-controls.cjs');
const {validateActionResult,validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {siteSearchURL,wayTo}=require('../src/core/site-search.cjs');
const q=t=>interpretRequest(t),control=t=>{const a=q(t);return a.page||a.control||a.type;};

test('a complaint becomes a check, in the words people use for it',()=>{
  for(const t of ["The sound isn't working",'no sound','Why is there no sound?',"I can't hear anything","my speakers don't work",'the sound stopped working',"why isn't the sound working?",'fix the sound','I have no audio','there is no sound on my computer','my headphones won\'t work'])assert.equal(control(t),'sound-check',t);
  for(const t of ["my wifi isn't working",'the internet is slow','the internet is down','no internet connection'])assert.equal(control(t),'internet',t);
  assert.equal(control("my printer won't print"),'printers');assert.equal(control("my mic isn't working"),'microphone');assert.equal(control("the camera doesn't work"),'camera');assert.equal(control("bluetooth isn't working"),'bluetooth-settings');
  // Asking for silence is still asking for silence, and a quiet video is still turned up.
  assert.equal(control('sound off'),'mute');assert.equal(control('mute it'),'mute');assert.equal(control("I can't hear it"),'volume-up');
  for(const t of ['my marriage is not working','this approach is not working','why is the sound of thunder so loud'])assert.equal(q(t).type,'ai',t);
});

// A Windows stand-in: remembers the level and mute, like the real helper reads them back.
function windows({present=true,level=45,muted=false,playing=false,output='Speakers',others=[],stuck=false}={}){
  const calls=[],opened=[],v={level,muted};
  const host={call:async p=>{calls.push(p.action);const before={...v};
    if(p.action==='sound')return present?{present,output,others,playing,volume:{...v}}:{present:false};
    if(!stuck){if(p.action==='mute')v.muted=p.muted;if(p.action==='volume'){v.level=p.level;v.muted=false;}}
    return {volume:{...v},before,verified:true};}};
  const run=async(action={type:'system',control:'sound-check'})=>validateActionResult('system',await runSystemAction(action,{host,openSettings:async uri=>{opened.push(uri);}}));
  return {run,calls,opened,v};
}
test('muted or turned down is put right at once, and can be undone',async()=>{
  let w=windows({muted:true}),r=await w.run();
  assert.equal(r.message,'The sound was muted. It’s back on, at 45% through Speakers.');assert.deepEqual(w.v,{level:45,muted:false});
  await w.run(r.undo);assert.equal(w.v.muted,true,'undo mutes it again');
  w=windows({level:4});r=await w.run();assert.equal(r.message,'The volume was only 4%. It’s up now, at 40% through Speakers.');
  await w.run(r.undo);assert.equal(w.v.level,4);
  w=windows({level:0});assert.match((await w.run()).message,/^The volume was all the way down\. It’s up now, at 40%/);
  await assert.rejects(windows({muted:true,stuck:true}).run(),/didn’t turn the sound back on/,'never claims a fix Windows did not confirm');
});
test('otherwise Talby says what is really happening, and changes nothing',async()=>{
  let w=windows({playing:true,output:'LG TV',others:['Headphones (Realtek)']}),r=await w.run();
  assert.equal(r.message,'Sound is playing right now through LG TV, at 45%. If you expected it from Headphones (Realtek), pick it in the sound settings I opened.');
  assert.deepEqual([w.calls,w.opened,r.undo],[['sound'],['ms-settings:sound'],undefined]);
  w=windows();r=await w.run();assert.match(r.message,/nothing is playing right now\. The app or video may be paused/);assert.deepEqual(w.opened,[]);
  assert.doesNotMatch((await windows({playing:null}).run()).message,/nothing is playing/,'unknown is not reported as silence');
  r=await windows({present:false}).run();assert.match(r.message,/can’t find any speakers or headphones/);
  assert.match(describeControl(validateSystemStep({type:'system',control:'sound-check'})),/no sound/);
});
test('muting by voice can be undone: the helper says what it was before',async()=>{
  const w=windows();const r=await w.run({type:'system',control:'mute'});assert.deepEqual(r.undo,{type:'system',control:'unmute'});
  const source=fs.readFileSync(path.join(__dirname,'../desktop/native-host/TalbySystemHost.cs'),'utf8');
  assert.match(source,/static object SetMute[\s\S]{0,700}before=before,verified=true/);
});

test('asking the way opens the way, not only the place',()=>{
  const way=t=>{const a=validateAction(q(t));assert.equal(a.site,'directions',t);return a.query;};
  assert.equal(way('How do I get to the airport?'),'the airport');assert.equal(way('directions home'),'home');assert.equal(way('take me home'),'home');assert.equal(way('traffic to work'),'work');
  assert.equal(way('how long does it take to get to Piraeus'),'Piraeus');assert.equal(way('how long does it take to walk to Syntagma'),'Syntagma on foot');
  assert.equal(way('directions from Athens to Patras'),'from Athens to Patras');assert.equal(way('how do I get from here to the station'),'the station');
  for(const t of ['how do I get to know someone','how do I get to the end of the document','how do I get to sleep','how do I get to the next level','how do I get to the recycle bin'])assert.notEqual(q(t).site,'directions',t);
  assert.equal(control('how do I get to the settings'),'home');
  assert.equal(q('where is the nearest pharmacy').site,'maps','a place nearby is still a list of places');
});
test('the address holds where from, where to and how',()=>{
  const u=t=>new URL(siteSearchURL('directions',t)),p=(t,k)=>u(t).searchParams.get(k);
  assert.equal(u('the airport').origin+u('the airport').pathname,'https://www.google.com/maps/dir/');assert.equal(p('the airport','destination'),'airport');
  const t='from Athens to Patras by train';assert.deepEqual([p(t,'origin'),p(t,'destination'),p(t,'travelmode')],['Athens','Patras','transit']);
  assert.equal(p('Syntagma on foot','travelmode'),'walking');assert.equal(p('the beach by bike','travelmode'),'bicycling');assert.equal(p('Marks & Spencer','destination'),'Marks & Spencer');assert.equal(p('Welcome to Las Vegas sign','destination'),'Welcome to Las Vegas sign');
  assert.equal(wayTo('home'),'Opened the way home');assert.equal(wayTo('work'),'Opened the way to work');assert.equal(wayTo('from A to B'),'Opened the way from A to B');
  assert.equal(actionReview(q('directions home')).target,'Google Maps directions');
});

test('things said by name, pictures and the last few minutes',()=>{
  assert.equal(q('task manager').name,'task manager');assert.equal(q('clipboard history').type,'clip-history');assert.equal(control('update my computer'),'update');assert.equal(control('printer settings'),'printers');
  assert.deepEqual(q('show me pictures of cats'),{type:'search',query:'cats',site:'images'});assert.deepEqual(q('search images of cats'),{type:'search',query:'cats',site:'images'});
  for(const t of ['show me photos of my dog','show me pictures of us'])assert.notEqual(q(t).site,'images',t+' are the person\'s own');
  assert.deepEqual(q('add 5 minutes'),{type:'timer-control',op:'extend',minutes:5});assert.deepEqual(q('turn on subtitles'),{type:'click',name:'subtitles'});
  for(const t of ['play that again','start over','from the beginning'])assert.deepEqual(q(t),{type:'media',key:'seek',at:0},t);
});
