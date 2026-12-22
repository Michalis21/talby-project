'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:q}=require('../src/core/request-routing.cjs'),{AfterSong,windowsPlayer}=require('../src/core/after-song.cjs'),{mediaSession,_script}=require('../src/core/media-session.cjs');
const op=t=>{const a=q(t);return a.topic==='after-song'?a.op:a.type;};
test('the end of a song, an episode or a film is a time (CAT-A443)',()=>{
  for(const t of ['Stop after this song','pause when this episode ends','after this song, stop the music','stop playing after this one','turn the music off when this track is over','pause it at the end of this video'])assert.equal(op(t),'pause',t);
  assert.deepEqual(q('Remind me to take the pizza out when the movie ends'),{type:'help',topic:'after-song',op:'tell',thing:'movie',about:'take the pizza out'});assert.equal(op('tell me when this song ends'),'tell');
  assert.deepEqual(q('Turn the screen off after this video'),{type:'help',topic:'after-song',op:'run',thing:'video',run:'Turn the screen off'});assert.equal(op("don't stop after this song"),'cancel');
  assert.deepEqual(q('sleep timer 20 minutes'),q('pause the music in 20 minutes'));
  for(const t of ["tell me when it's done",'what is this song about','remind me to call mom after lunch','tell me when my download is done','delete my files after this song','send Anna a message when the movie ends','stop the music in 20 minutes','write a story that stops after this song'])assert.notEqual(q(t).topic,'after-song',t);
});
test('when it ends is told by the clock, from the player’s own timeline',async()=>{
  for(const t of ['When does this movie end?','what time does this film finish','how much is left of this song','how long until this episode ends','how long is this video','how much time left in this podcast'])assert.equal(op(t),'when',t);
  for(const t of ['how long is the Titanic movie','when does the war end','how much time is left','what time does the shop close','when does my timer end'])assert.notEqual(op(t),'when',t);
  const {clockTime}=require('../src/core/clock.cjs');
  assert.equal(await room({title:'Dune',at:3600000,end:9300000}).w.when('movie'),`“Dune” ends at ${clockTime(5700000)}, in 1 hour and 35 minutes. It’s 2 hours and 35 minutes long.`);
  assert.equal(await room({status:'Paused',at:100000}).w.when('song'),'“Blue” is paused, with 2 minutes left. It’s 3 minutes long.');
  assert.match(await room({end:0}).w.when('video'),/doesn’t say how long it is/);
});
// A player and a clock that both move only when told.
function room({title='Blue',at=0,end=200000,status='Playing'}={}){
  let now=0,due=[];const p={title,at,end,status},told=[],ran=[],paused=[];
  const w=new AfterSong({now:()=>now,setTimer:(fn,ms)=>{const t={fn,at:now+ms,unref(){}};due.push(t);return t;},clearTimer:t=>{due=due.filter(x=>x!==t);},
    place:async()=>p.gone?null:{session:{app:'Spotify.exe',status:p.status,title:p.title,artist:'A'},at:p.at,end:p.end},pause:async app=>{paused.push([app,p.at]);p.status='Paused';return !p.stuck;},tell:m=>told.push(m),run:x=>ran.push(x)});
  const go=async ms=>{const stop=now+ms;for(;;){due.sort((a,b)=>a.at-b.at);const t=due[0],to=t&&t.at<=stop?t.at:stop;if(p.status==='Playing')p.at=Math.min(p.end,p.at+to-now);now=to;if(!t||t.at>stop)return;due.shift();t.fn();await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));}};
  return {w,p,told,ran,paused,go,waiting:()=>due.length};
}
const song={op:'pause',thing:'song'};
test('it pauses just before the end, so the next song never starts',async()=>{
  const r=room();assert.equal(await r.w.start(song),'I’ll pause it when “Blue” ends, in 3 minutes.');await r.go(199000);assert.deepEqual(r.paused,[]);await r.go(1000);
  assert.equal(r.paused.length,1);assert.ok(r.paused[0][1]>199000&&r.paused[0][1]<200000);assert.deepEqual(r.told,['“Blue” is over, so I paused it there.']);assert.equal(r.waiting(),0);
});
test('a pause or a jump in the song moves the moment along',async()=>{
  const r=room();await r.w.start(song);await r.go(20000);r.p.status='Paused';await r.go(600000);assert.deepEqual(r.told,[]);r.p.status='Playing';await r.go(170000);assert.deepEqual(r.paused,[]);await r.go(20000);assert.equal(r.paused.length,1);
  const j=room();await j.w.start(song);await j.go(1000);j.p.at=190000;await j.go(40000);assert.equal(j.paused.length,1);
});
test('skipping to another song lets it go, and says so; the wrong song is never stopped',async()=>{
  const r=room();await r.w.start(song);await r.go(20000);Object.assign(r.p,{title:'Green',at:0});await r.go(400000);assert.deepEqual(r.paused,[]);assert.deepEqual(r.told,['You moved on from “Blue”, so I let that go.']);
  const t=room();await t.w.start({op:'tell',thing:'movie',about:'take the pizza out'});await t.go(20000);t.p.gone=true;await t.go(60000);assert.deepEqual(t.told,['“Blue” stopped before its end. You wanted a reminder: take the pizza out.']);
});
test('a reminder and an action wait for the end too',async()=>{
  const t=room();assert.match(await t.w.start({op:'tell',thing:'movie',about:'take the pizza out'}),/^I’ll remind you to take the pizza out when “Blue” ends/);await t.go(201000);assert.deepEqual(t.told,['“Blue” is over. You wanted a reminder: take the pizza out.']);
  const r=room({end:7500000});assert.equal(await r.w.start({op:'run',thing:'video',run:'Turn the screen off'}),'Turn the screen off: I’ll do that when “Blue” ends, in 2 hours and 5 minutes.');await r.go(7501000);assert.deepEqual(r.ran,['Turn the screen off']);assert.deepEqual(r.paused,[]);
});
test('what cannot be waited for is said at once',async()=>{
  assert.match(await room({status:'Paused'}).w.start(song),/^Nothing is playing/);assert.match(await room({end:0}).w.start(song),/doesn’t say when it ends/);
  const s=room();await s.w.start(song);assert.equal(s.w.stop(),true);await s.go(300000);assert.deepEqual(s.told,[]);assert.equal(s.w.stop(),false);
  const k=room();k.p.stuck=true;await k.w.start(song);await k.go(200000);assert.match(k.told[0],/didn’t take the pause/);
});
test('the place comes from Windows, and nonsense is not a time',async()=>{
  assert.match(_script('place',''),/outcome='place'/);
  const answer=o=>mediaSession('place',{platform:'win32',runProcess:async()=>({stdout:JSON.stringify(o)})}),session={app:'Spotify.exe',status:'Playing',title:'Blue'};
  assert.deepEqual((({at,end})=>({at,end}))(await answer({outcome:'place',session,at:5000,end:9000})),{at:5000,end:9000});assert.equal((await answer({outcome:'place',session,at:'x',end:-4})).end,0);
  const asked=[];const p=windowsPlayer({APP_TARGETS:{spotify:'^spotify'},mediaSession:async(a,o)=>{asked.push([a,o.app]);return {outcome:a==='pause'?'paused':'no-session'};}});assert.equal(await p.place('Spotify.exe'),null);assert.equal(await p.pause('Spotify.exe'),true);assert.deepEqual(asked,[['place','spotify'],['pause','spotify']]);
});
