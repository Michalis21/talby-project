'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {start,end,silent,cleanSituation,KEEP_MS}=require('../src/core/situations.cjs');
const {situationMedia}=require('../src/core/situation-media.cjs');
const NOW=new Date(2026,11,22,14,0).getTime(),HOUR=3600000;
const read=text=>{const a=interpretRequest(text);return a.topic==='situation'?a.op==='end'?'end':a.name+(a.seconds?' '+a.seconds:''):a.type;};
// A small PC: one player, a theme, a wake request.
function pc({playing='Spotify.exe',dark=false,awake=false,quietUntil=0}={}){
  const p={playing,paused:'',dark,awake,calls:[]};
  p.deps={nameOf:id=>id.replace('.exe',''),playing:async()=>p.playing,pause:async()=>{p.calls.push('pause');p.paused=p.playing;p.playing='';return true;},
    resume:async id=>{p.calls.push('play '+id);if(p.paused!==id)return false;p.playing=id;p.paused='';return true;},
    dark:async on=>{const before=p.dark;p.dark=on;p.calls.push('dark '+on);return {now:on,before};},isDark:async()=>p.dark,
    awake:async minutes=>{p.awake=minutes>0;p.calls.push('awake '+minutes);},isAwake:()=>p.awake,quietUntil};
  return p;
}

test('people say what is happening, in their own words',()=>{
  for(const [text,want] of [['I’m on a call','call'],['I’m in a meeting for an hour','call 3600'],['okay talby, I’m joining a Zoom call','call'],['My meeting is starting','call'],['I’m presenting','present'],['Movie time!','movie'],['I’m watching a movie','movie'],['Let’s watch a film','movie'],
    ['Be right back','away'],['BRB','away'],['Back in ten minutes','away 600'],['I’m going to lunch','away'],['I’m taking a break for 15 minutes','away 900'],['I’m on a break for 15 minutes','away 900'],['I’m in a meeting for the next hour','call 3600'],['I’m going to bed','sleep'],['Bedtime','sleep'],
    ['The meeting’s over','end'],['The movie is over','end'],['I’m off the phone','end'],['I’m done presenting','end']])assert.equal(read(text),want,text);
});
test('talking about a meeting, a movie or a bed is not one starting now',()=>{
  for(const text of ['I’m in a meeting tomorrow','I have a meeting at 3','I’m going to bed in ten minutes','What movie should I watch?','Search YouTube for movie time','I’m leaving my job','How do I end a call politely?','Back','Is the movie over budget?','I’m on a call with a difficult client, what should I say?'])
    assert.doesNotMatch(read(text),/^(?:call|present|movie|away|sleep|end)/,text);
  assert.equal(interpretRequest('Good night').topic,'close-day');
  assert.equal(interpretRequest('Leave me alone for an hour').topic,'tolby-quiet');
});
test('a call pauses the music, and the end of it brings back only what Talby changed',async()=>{
  const p=pc(),{state,message}=await start({name:'call'},p.deps,null,NOW);
  assert.equal(message,'I paused Spotify, and I’ll stay quiet and answer in writing until 15:00. Say “The call’s over” when you’re done.');
  assert.ok(silent(state,NOW+1));assert.ok(!silent(state,NOW+HOUR+1),'speaks again when the time is up');
  p.deps.quietUntil=state.quiet.set;const done=await end(state,p.deps,NOW+HOUR/2);
  assert.equal(done.message,'Spotify is playing again.');assert.equal(done.quietUntil,0);assert.equal(p.playing,'Spotify.exe');
});
test('music that was already paused stays paused, and dark mode that was on stays on',async()=>{
  const p=pc({playing:'',dark:true}),{state,message}=await start({name:'movie'},p.deps,null,NOW);
  assert.match(message,/^I kept the screen on, and I’ll stay quiet and answer in writing until 17:00\./);
  const done=await end(state,p.deps,NOW+HOUR);
  assert.equal(done.message,'Everything is as you left it.');assert.equal(p.dark,true);assert.equal(p.awake,false);assert.ok(!p.calls.some(c=>/play|pause/.test(c)));
});
test('what the person changed in the meantime wins',async()=>{
  const p=pc(),{state}=await start({name:'movie'},p.deps,null,NOW);assert.equal(p.dark,true);
  p.dark=false;assert.equal((await end(state,p.deps,NOW+HOUR)).message,'Everything is as you left it.');
  const q=pc(),away=await start({name:'away'},q.deps,null,NOW);q.playing='vlc.exe';q.deps.quietUntil=NOW+9*HOUR;
  const done=await end(away.state,q.deps,NOW+HOUR/4);assert.ok(!q.calls.includes('play Spotify.exe'),'never two players at once');assert.equal(done.quietUntil,NOW+9*HOUR);
});
test('music does not start hours later or in the morning, and an earlier quiet time is kept',async()=>{
  for(const [name,later] of [['away',5*HOUR],['sleep',2*HOUR]]){const p=pc(),s=await start({name},p.deps,null,NOW);await end(s.state,p.deps,NOW+later);assert.ok(!p.calls.some(c=>/^play/.test(c)),name);}
  const p=pc({quietUntil:NOW+4*HOUR}),s=await start({name:'call'},p.deps,null,NOW);assert.equal(s.state.quiet.set,NOW+4*HOUR);p.deps.quietUntil=s.state.quiet.set;
  assert.equal((await end(s.state,p.deps,NOW+HOUR)).quietUntil,NOW+4*HOUR);
});
test('one situation after another still remembers the first, and a missing part never stops the rest',async()=>{
  const p=pc(),first=await start({name:'away'},p.deps,null,NOW);p.deps.quietUntil=first.state.quiet.set;
  const second=await start({name:'call'},p.deps,first.state,NOW+60000);assert.equal(second.state.paused,'Spotify.exe');p.deps.quietUntil=second.state.quiet.set;
  assert.deepEqual([(await end(second.state,p.deps,NOW+120000)).quietUntil,p.playing],[0,'Spotify.exe']);
  const q=pc();q.deps.playing=async()=>{throw new Error('no media');};q.deps.dark=async()=>{throw new Error('no theme');};
  assert.match((await start({name:'call'},q.deps,null,NOW)).message,/^I’ll stay quiet/);assert.match((await start({name:'movie'},q.deps,null,NOW)).message,/^I kept the screen on/);
});
test('the saved situation is checked when Talby starts again',()=>{
  const good={name:'call',at:NOW,until:NOW+HOUR,paused:'Spotify.exe',quiet:{set:NOW+HOUR,was:0}};
  assert.deepEqual(cleanSituation(good,NOW+1),{...good,dark:false,awake:false});
  for(const bad of [null,[],{...good,name:'constructor'},{...good,at:'x'},{...good,until:Infinity},{...good,until:NOW+KEEP_MS*2}])assert.equal(cleanSituation(bad,NOW+1),null);
  assert.equal(cleanSituation(good,NOW+KEEP_MS+1),null);assert.equal(cleanSituation({...good,quiet:{set:'x'}},NOW+1).quiet,null);
});
test('a call in the browser is never paused, and only the same player starts again',async()=>{
  const seen=[],make=sessions=>situationMedia({session:async(action,o)=>{seen.push([action,o.app]);return action==='status'?{sessions}:{outcome:action==='pause'?'paused':'playing'};}});
  assert.equal(await make([{app:'chrome.exe',status:'Playing',title:'Meet - abc-defg-hij',artist:'meet.google.com'}]).playing(),'');
  const both=make([{app:'chrome.exe',status:'Playing',title:'Zoom Meeting',artist:''},{app:'Spotify.exe',status:'Playing',title:'Yellow',artist:'Coldplay'}]);
  assert.equal(await both.playing(),'Spotify.exe');assert.equal(await both.pause(),true);assert.deepEqual(seen.at(-1),['pause','spotify']);
  assert.equal(await make([{app:'Spotify.exe',status:'Paused',title:'Yellow'}]).resume('Spotify.exe'),true);
  assert.equal(await make([{app:'vlc.exe',status:'Paused',title:'x'}]).resume('Spotify.exe'),false);
  assert.equal(await make([{app:'mystery',status:'Playing',title:'x'}]).playing(),'','a player Talby cannot name is left alone');
});
test('spoken answers, prepared speech and the short “Done” all wait during a call',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.equal(main.match(/&&speaksAnswers\(\)/g).length,3);assert.match(main,/busy:screenLocked\|\|situations\.silent/);
});
