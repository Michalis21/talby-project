'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runMedia,validateMediaStep}=require('../src/core/media-controls.cjs');
const {mediaSession}=require('../src/core/media-session.cjs');
const {validateActionResult,validateAction}=require('../src/core/action-registry.cjs');
const seek=move=>({type:'media',key:'seek',...move});

test('moving inside what is playing, the way people say it (CAT-A369)',()=>{
  const cases={'Rewind 30 seconds.':{by:-30},'go back ten seconds':{by:-10},'skip ahead a minute and a half':{by:90},'fast forward 2 minutes and 30 seconds':{by:150},'back 15 seconds':{by:-15},
    'rewind':{by:-10},'fast forward':{by:30},'Jump to 2:30':{at:150},'go to 1:05:20 in the video':{at:3920},'skip to minute 12':{at:720},'skip to the middle':{part:.5},
    'Start the video over':{at:0},'play it from the beginning':{at:0},'Hey Talby, rewind 20 seconds':{by:-20},'What did he say?':{by:-15},'wait, what did she just say':{by:-15},'I missed that':{by:-15}};
  for(const [say,move] of Object.entries(cases)){const action=interpretRequest(say);assert.deepEqual(action,seek(move),say);validateAction(action);}
});
test('nearby requests keep their own meaning',()=>{
  const kind=text=>{const r=interpretRequest(text);return [r.type,r.key||r.combo||r.op||r.page].filter(Boolean).join(' ');};
  assert.equal(kind('go back'),'keys alt+left');assert.equal(kind('skip this song'),'media next');assert.equal(kind('restart the song'),'media previous');assert.equal(kind('what did you say'),'repeat');
  assert.equal(kind('back up my files'),'system backup');assert.equal(kind('jump to chrome'),'window focus');assert.equal(kind('set a timer for 30 seconds'),'timer');
  assert.equal(kind('remind me to go back in 10 minutes'),'timer');assert.notEqual(kind('go to 3:00 pm'),'media seek');assert.notEqual(kind('rewind 0 seconds'),'media seek');
  assert.deepEqual(interpretRequest('skip the intro'),{type:'click',name:'skip intro'});assert.deepEqual(interpretRequest('skip the ad'),{type:'click',name:'skip'});
});
test('a move is one kind, in range',()=>{
  for(const bad of [{},{by:0},{by:1,at:2},{at:-1},{at:1e6},{part:0},{part:1},{by:1.5}])assert.throws(()=>validateMediaStep(seek(bad)),undefined,JSON.stringify(bad));
  assert.throws(()=>validateMediaStep({type:'media',key:'pause',by:5}));
});
test('the new place comes from Windows, and undo returns to the exact spot',async()=>{
  const session={app:'chrome.exe',status:'Playing',title:'Lecture 4',artist:'YouTube',album:''},at=(from,to)=>async()=>({outcome:'sought',session,seek:{from,to,length:3600000}});
  let r=await runMedia(seek({by:-30}),{session:at(160000,130200)});
  assert.equal(r.message,'Went back 30 seconds, to 2:10 in “Lecture 4” by YouTube in Chrome.');assert.deepEqual(r.undo,seek({at:160}));validateActionResult('media',r,seek({by:-30}));
  r=await runMedia(seek({by:-30}),{session:at(12000,0)});assert.match(r.message,/^Back to the start of “Lecture 4”/);
  r=await runMedia(seek({at:3900}),{session:at(12000,3599000)});assert.match(r.message,/^Went to the end/);
  r=await runMedia(seek({by:600}),{session:at(3400000,3480000)});assert.match(r.message,/^Now at 58:00/,'a shorter move than asked is not called what was asked');
  await assert.rejects(runMedia(seek({by:5}),{session:async()=>({outcome:'live',session})}),e=>e.notStarted&&/live stream/.test(e.message));
  await assert.rejects(runMedia(seek({by:5}),{session:async()=>({outcome:'unavailable',session})}),e=>e.notStarted&&/doesn’t allow/.test(e.message));
  const host={call:async()=>assert.fail('no media key moves inside a song')};
  await assert.rejects(runMedia(seek({by:5}),{host,session:async()=>{throw Object.assign(new Error('x'),{unavailable:true});}}),e=>e.notStarted);
});
test('Windows gets numbers only, and a damaged answer is never reported as done',async()=>{
  let sent='';const run=out=>async(_,args)=>{sent=Buffer.from(args.at(-1),'base64').toString('utf16le');return {stdout:JSON.stringify(out)};};
  const good={outcome:'sought',session:{app:'vlc.exe',status:'Playing',title:'A'},seek:{from:5000,to:35000,length:90000}};
  const r=await mediaSession('seek',{seek:{by:30},platform:'win32',runProcess:run(good)});assert.deepEqual(r.seek,good.seek);
  assert.match(sent,/\$by=30000\n\$at=\$null\n\$part=\$null/);assert.match(sent,/IsPlaybackPositionEnabled/);
  await assert.rejects(mediaSession('seek',{seek:{at:1},platform:'win32',runProcess:run({...good,seek:{from:1}})}),e=>e.mayHaveRun);
});
