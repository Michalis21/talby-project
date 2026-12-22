'use strict';
// CAT-A380 (shuffle and repeat in any player) and CAT-A381 (how far, notes, pages).
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runMedia,validateMediaStep}=require('../src/core/media-controls.cjs');
const {mediaSession}=require('../src/core/media-session.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');
const short=t=>{const a=validateAction(interpretRequest(t));return [a.key,a.mode,a.app].filter(Boolean).join(' ');};

test('shuffle and repeat, the way people say it',()=>{
  for(const [t,want] of Object.entries({'Shuffle.':'shuffle on','shuffle my music':'shuffle on','turn shuffle on':'shuffle on','play my playlist on shuffle':'shuffle on','shuffle on Spotify':'shuffle on spotify','Talby, turn off shuffle':'shuffle off','stop shuffling':'shuffle off','play it in order':'shuffle off',
    'repeat this song':'repeat one','put this on repeat':'repeat one','loop this':'repeat one','keep this song on loop please':'repeat one','repeat the playlist':'repeat all','turn on repeat':'repeat all','stop repeating':'repeat off','repeat off':'repeat off','take this song off repeat':'repeat off'}))assert.equal(short(t),want,t);
  for(const t of ['repeat','repeat that','say that again'])assert.equal(interpretRequest(t).type,'repeat',t);
  for(const t of ['repeat after me','shuffle the deck of cards','turn shuffle'])assert.notEqual(interpretRequest(t).type,'media',t);
  for(const bad of [{key:'shuffle'},{key:'shuffle',mode:'one'},{key:'repeat',mode:'on'},{key:'pause',mode:'on'}])assert.throws(()=>validateMediaStep({type:'media',...bad}));
  assert.match(actionReview(validateAction(interpretRequest('shuffle'))).data,/Undo that/);
});
test('the state is read back, and undo restores what was there',async()=>{
  const session={app:'Spotify.exe',status:'Playing',title:'Hey Jude',artist:'The Beatles',album:''},reply=(from,to)=>async(action,options)=>{assert.equal(options.mode,to);return {outcome:'mode',session,mode:{from,to}};};
  const run=async(t,from,to)=>{const a=interpretRequest(t),r=await runMedia(a,{session:reply(from,to)});validateActionResult('media',r,a);return r;};
  let r=await run('shuffle','off','on');assert.equal(r.message,'Shuffle is on in Spotify.');assert.deepEqual(r.undo,{type:'media',key:'shuffle',mode:'off'});validateAction(r.undo);
  r=await run('shuffle','on','on');assert.equal(r.message,'Shuffle is already on in Spotify.');assert.equal(r.undo,undefined);assert.equal(r.evidence.state,'unchanged');
  r=await run('repeat this song','all','one');assert.equal(r.message,'“Hey Jude” by The Beatles in Spotify is on repeat.');assert.equal(r.undo.mode,'all');
  assert.equal((await run('repeat the playlist','off','all')).message,'Spotify repeats the whole list.');assert.equal((await run('stop repeating','one','off')).message,'Repeat is off in Spotify.');
  await assert.rejects(runMedia(interpretRequest('shuffle'),{session:async()=>({outcome:'unavailable',session:{...session,app:'chrome.exe'}})}),e=>e.notStarted&&/Chrome doesn’t let other apps change shuffle/.test(e.message));
  await assert.rejects(runMedia(interpretRequest('shuffle'),{host:{call:async()=>assert.fail('there is no media key for shuffle')},session:async()=>{throw Object.assign(new Error('x'),{unavailable:true});}}),e=>e.notStarted&&/nothing was changed/.test(e.message));
});
test('Windows gets a fixed word, and a damaged answer is never reported as done',async()=>{
  let sent='';const run=out=>async(_,args)=>{sent=Buffer.from(args.at(-1),'base64').toString('utf16le');return {stdout:JSON.stringify(out)};};
  const good={outcome:'mode',session:{app:'Spotify.exe',status:'Playing',title:'A'},mode:{from:'off',to:'one'}};
  assert.deepEqual((await mediaSession('repeat',{mode:'one',platform:'win32',runProcess:run(good)})).mode,good.mode);assert.match(sent,/\$want='one'/);
  await assert.rejects(mediaSession('repeat',{mode:'all',platform:'win32',runProcess:run(good)}),e=>e.mayHaveRun);
  await assert.rejects(mediaSession('repeat',{mode:"one';exit",platform:'win32',runProcess:run(good)}),/Unsupported/);await assert.rejects(mediaSession('pause',{mode:'on',platform:'win32',runProcess:run(good)}),/Unsupported/);
});
test('how far and how long to get there open the way, and only then',()=>{
  const way=t=>{const r=interpretRequest(t);return r.site==='directions'?r.query:r.type;};
  for(const [t,want] of Object.entries({'How far is Patras from Athens?':'from Athens to Patras','how long does it take from Athens to Patras':'from Athens to Patras','how long to drive to Patras':'Patras','how far is it to Patras':'Patras','how far away is the airport from here':'the airport','how long is the drive from Athens to Patras':'from Athens to Patras','how long does it take to get to the airport':'the airport'}))assert.equal(way(t),want,t);
  for(const t of ['how far is the moon','how far is the moon from the earth','how long is the movie','how long to cook a chicken from frozen','how long does it take to go to sleep','how long does it take to get to know someone','how far is too far'])assert.equal(way(t),'ai',t);
});
test('several pages back, the alarm time, yesterday’s photo, a new note',()=>{
  assert.deepEqual(interpretRequest('go back two pages'),{type:'keys',combo:'alt+left',repeat:2});assert.equal(interpretRequest('go forward 3 pages').repeat,3);
  assert.equal(interpretRequest('what time did I set the alarm for').type,'timer-list');assert.equal(interpretRequest('copy the last thing you said').op,'copy-answer');
  assert.equal(interpretRequest('find the photo from yesterday').op,'recent');assert.equal(interpretRequest('add a note').clarification.kind,'note');assert.equal(interpretRequest('add a note call Anna').text,'call Anna');
});
