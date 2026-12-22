'use strict';
// CAT-A373 (the volume of one app) and CAT-A374 (a window to another screen).
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runSystemAction}=require('../src/core/system-controls.cjs');
const {runWindowAction}=require('../src/core/window-control.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');
const q=t=>validateAction(interpretRequest(t)),short=t=>{const a=q(t);return a.control==='app-volume'?[a.app,a.op,a.level??a.step].filter(v=>v!==undefined).join(' '):a.control||a.type;};

test('one app is turned up, down or off in the words people use',()=>{
  const cases={'turn Spotify down':'spotify down','Turn down Spotify.':'spotify down','lower Spotify':'spotify down','turn Chrome up a bit':'chrome up 10','turn up Chrome a lot':'chrome up 40','make Spotify quieter':'spotify down','make Chrome a little louder':'chrome up 10',
    'set Spotify to 30%':'spotify set 30','Spotify volume 20 percent':'spotify set 20','turn Spotify down to thirty':'spotify set 30','set the volume of Discord to 50':'discord set 50','turn down Spotify by 15':'spotify down 15',
    'mute Discord':'discord mute','unmute Discord':'discord unmute','YouTube is too loud':'youtube down','mute YouTube':'youtube mute','mute everything except Zoom':'zoom only','I only want to hear Spotify':'spotify only','unmute everything':'everything unmute'};
  for(const [t,want] of Object.entries(cases))assert.equal(short(t),want,t);
  // The volume of the PC, the screen and everything else keep their own meaning.
  for(const [t,want] of Object.entries({'turn it down':'volume-down','turn the music down':'volume-down','set the volume to 40':'volume-set','mute':'mute','mute my computer':'mute','turn the brightness down':'brightness-down','mute my mic':'mic-off'}))assert.equal(short(t),want,t);
  for(const t of ['turn down the offer','turn down the job politely','make the text louder'])assert.equal(interpretRequest(t).type,'ai',t);
  assert.throws(()=>validateAction({type:'system',control:'app-volume',app:'spotify',op:'set',level:140}));assert.throws(()=>validateAction({type:'system',control:'app-volume',app:'everything',op:'mute'}));assert.throws(()=>validateAction({type:'system',control:'app-volume',app:'made up thing',op:'mute'}));
  assert.match(actionReview(q('mute everything except Zoom')).data,/^Mute every app except Zoom/);
});

// A Windows volume mixer: one entry per app, changed and read back like the helper does.
function mixer(apps,{muted=false}={}){
  const state=Object.fromEntries(Object.entries(apps).map(([k,level])=>[k,{level,muted:false}])),pc={muted},asked=[];
  const host={call:async p=>{asked.push(p);
    if(p.action==='mute'){const before={muted:pc.muted,level:50};pc.muted=p.muted;return {volume:{...pc,level:50},before};}
    const out=[];for(const [app,v] of Object.entries(state)){if(p.apps.includes(app)===!!p.except)continue;const before={...v};if(p.muted!==undefined)v.muted=p.muted;else{v.level=p.level??Math.max(0,Math.min(100,v.level+p.delta));if(v.level&&(p.level!==undefined||p.delta>0))v.muted=false;}out.push({app,...v,before});}
    return {apps:out,verified:true};}};
  return {state,pc,asked,run:async a=>validateActionResult('system',await runSystemAction(typeof a==='string'?q(a):a,{host}))};
}
test('the level is read back, other apps stay as they are, and undo is exact',async()=>{
  const m=mixer({spotify:80,chrome:60});let r=await m.run('turn Spotify down');
  assert.equal(r.message,'Spotify is at 60%.');assert.deepEqual([m.state.spotify.level,m.state.chrome.level],[60,60]);
  await m.run(r.undo);assert.equal(m.state.spotify.level,80);
  r=await m.run('mute Spotify');assert.equal(r.message,'Spotify is muted.');await m.run(r.undo);assert.equal(m.state.spotify.muted,false);
  assert.match((await m.run('set Spotify to 100')).message,/^Spotify is at 100%\.$/);assert.match((await m.run('turn Spotify up')).message,/as loud as Spotify goes/);
  await m.run('mute Spotify');r=await m.run('turn Spotify down');assert.equal(r.message,'Spotify is at 80%. It’s still muted.');assert.equal(m.state.spotify.muted,true,'quieter never makes a muted app sound');assert.equal(r.undo,undefined);
  await m.run('unmute Spotify');
  r=await m.run('mute YouTube');assert.equal(r.message,'Chrome is muted. YouTube plays in there.','a site is only as quiet as its browser');
  await assert.rejects(m.run('mute Discord'),/Discord isn’t playing anything right now/);
});
test('only one app stays audible, and everything comes back',async()=>{
  const m=mixer({spotify:80,chrome:60,zoom:100});m.state.zoom.muted=true;
  const r=await m.run('mute everything except Zoom');assert.equal(r.message,'Only Zoom has sound now. Spotify and Chrome are muted until you say “Unmute everything”.');
  assert.deepEqual(Object.values(m.state).map(v=>v.muted),[true,true,false]);
  await m.run(r.undo);assert.ok(Object.values(m.state).every(v=>!v.muted));
  const quiet=mixer({spotify:80},{muted:true});assert.equal((await quiet.run('unmute everything')).message,'Sound is back on.');assert.equal(quiet.pc.muted,false);
  const call=mixer({zoom:100});assert.match((await call.run('mute Zoom')).message,/your microphone stays as it was/);
});

test('a window goes to the other screen and back',async()=>{
  const chrome={handle:'A1',pid:9,app:'chrome',title:'x'},sent=[];let reply={verified:true};
  const host={call:async p=>{sent.push(p);if(p.action==='apps')return {windows:[chrome]};if(reply instanceof Error)throw reply;return reply;}};
  const run=async a=>validateActionResult('window',await runWindowAction(typeof a==='string'?q(a):a,{host,remembered:chrome}));
  let r=await run('move Chrome to the other screen');assert.equal(r.message,'Moved Chrome to your other screen.');assert.equal(sent.at(-1).to,'other');
  assert.deepEqual(r.undo,{type:'window',app:'Chrome',op:'screen',to:'back'});r=await run(r.undo);assert.equal(sent.at(-1).to,'back');assert.equal(r.undo.to,'other');
  await run('put this on my left monitor');assert.equal(sent.at(-1).to,'left');
  reply={verified:true,already:true};assert.equal((await run('move Chrome to my main screen')).message,'Chrome is already on your main screen.');
  reply={verified:false};r=await run('send this window to my second monitor');assert.equal(r.evidence.state,'handoff');assert.match(r.message,/stayed where it was/);
  reply=Object.assign(new Error('Windows sees only one screen.'),{notStarted:true});await assert.rejects(run('move Chrome to the other screen'),/only one screen/);
  assert.equal(q('put this on the left').type,'desktop-position','a side of this screen is not another screen');
});
test('turning an app on or off opens or closes it',()=>{
  assert.equal(interpretRequest('turn on Spotify').target,'spotify');assert.deepEqual(interpretRequest('switch off Chrome'),{type:'window',op:'close',app:'chrome'});
  assert.equal(interpretRequest('turn on the kitchen lights').type,'ai');
});
