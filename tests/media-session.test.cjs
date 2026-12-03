'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runMedia}=require('../src/core/media-controls.cjs');
const {mediaSession,nowPlayingMessage,appName,_script}=require('../src/core/media-session.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const glance=require('../src/ui/pill-glance.js');

const song=(title,status='Playing',app='Spotify.exe',artist='Talby Fixture Band')=>({app,status,title,artist,album:''});
const fake=(answers)=>{const calls=[];const session=async(action,options)=>{calls.push({action,app:options.app});const a=answers[action];if(a instanceof Error)throw a;return typeof a==='function'?a():a;};return {session,calls};};

test('“pause” only pauses and “resume” only plays, so nothing paused starts by accident',()=>{
  for(const t of ['Pause my music.','pause the music','Pause the video.','Stop the music','Παύσε τη μουσική','Παύσε το βίντεο'])assert.deepEqual(parseIntent(t),{type:'media',key:'pause'},t);
  for(const t of ['Resume the music','Continue.','Play the video','Keep playing','Συνέχισε τη μουσική'])assert.deepEqual(parseIntent(t),{type:'media',key:'play'},t);
  assert.deepEqual(parseIntent('Play the next song.'),{type:'media',key:'next'});
  assert.deepEqual(parseIntent('toggle the music'),{type:'media',key:'play-pause'});
});

test('a named player is controlled on its own: YouTube, Netflix and Twitch mean the browser',()=>{
  assert.deepEqual(parseIntent('Pause YouTube'),{type:'media',key:'pause',app:'browser'});
  assert.deepEqual(parseIntent('pause the video on Netflix'),{type:'media',key:'pause',app:'browser'});
  assert.deepEqual(parseIntent('Resume VLC'),{type:'media',key:'play',app:'vlc'});
  assert.deepEqual(parseIntent('skip on Apple Music'),{type:'media',key:'next',app:'apple-music'});
  assert.equal(parseIntent('Pause Spotify').type,'spotify-media','Spotify keeps its own verified flow');
  assert.equal(parseIntent('Play YouTube').type==='media',false,'“play YouTube” opens YouTube, it is not a transport command');
  assert.deepEqual(interpretRequest('Pause my music.'),{type:'media',key:'pause'},'no “which player?” question');
});

test('every change is read back from Windows before Talby says it happened',async()=>{
  const {session,calls}=fake({pause:{outcome:'paused',session:song('Song One','Paused')},play:{outcome:'playing',session:song('Song One')},next:{outcome:'track-changed',session:song('Song Two')},
    previous:{outcome:'track-restarted',session:song('Song Two')},stop:{outcome:'stopped',session:song('Lo-fi beats','Paused','Chrome','YouTube')}});
  const cases=[[{type:'media',key:'pause'},'Paused “Song One” by Talby Fixture Band in Spotify.'],[{type:'media',key:'play'},'Playing “Song One” by Talby Fixture Band in Spotify.'],
    [{type:'media',key:'next'},'Now playing “Song Two” by Talby Fixture Band in Spotify.'],[{type:'media',key:'previous'},'Restarted “Song Two” by Talby Fixture Band in Spotify.'],
    [{type:'media',key:'stop',app:'browser'},'Stopped “Lo-fi beats” by YouTube in Chrome.']];
  for(const [action,message] of cases){
    const r=await runMedia(action,{session,host:{call:async()=>assert.fail('no media key when Windows answers')}});
    assert.equal(r.message,message);assert.deepEqual(r.evidence,{state:'verified',method:'media-session'});validateActionResult('media',r,action);
  }
  assert.deepEqual(calls.map(c=>c.action),['pause','play','next','previous','stop']);assert.equal(calls.at(-1).app,'browser');
});

test('nothing playing is said honestly and never toggled into playing',async()=>{
  const {session}=fake({pause:{outcome:'already-paused',session:song('Song One','Paused')},stop:{outcome:'no-session',session:null},play:{outcome:'no-session',session:null},
    next:{outcome:'unavailable',session:song('Song One')}});
  let r=await runMedia({type:'media',key:'pause'},{session});assert.equal(r.message,'Nothing is playing. Spotify is paused.');assert.equal(r.evidence.state,'unchanged');validateActionResult('media',r,{type:'media',key:'pause'});
  r=await runMedia({type:'media',key:'stop'},{session});assert.equal(r.message,'Nothing is playing right now.');
  await assert.rejects(runMedia({type:'media',key:'play'},{session}),e=>e.notStarted&&/nothing to control/.test(e.message));
  await assert.rejects(runMedia({type:'media',key:'next'},{session}),e=>e.notStarted&&/Spotify doesn’t allow skipping ahead/.test(e.message));
});

test('only when Windows’ media sessions are out of reach does Talby press a media key, and says it can’t confirm',async()=>{
  const {session}=fake({pause:Object.assign(new Error('no WinRT'),{unavailable:true}),next:Object.assign(new Error('timeout'),{mayHaveRun:true})});
  const keys=[];const host={call:async p=>{keys.push(p);return {};}};
  const r=await runMedia({type:'media',key:'pause'},{session,host});
  assert.deepEqual(keys,[{action:'media',key:'play-pause'}]);assert.equal(r.evidence.state,'handoff');assert.match(r.message,/doesn’t confirm/);
  await assert.rejects(runMedia({type:'media',key:'next'},{session,host}),e=>e.mayHaveRun,'a request that may have reached the player is not repeated with a key');
  assert.equal(keys.length,1);
});

test('what’s playing comes from the player’s own title and artist, paused players marked',async()=>{
  const status={outcome:'status',current:'Spotify.exe',sessions:[song('Song One','Paused'),song('Lo-fi beats','Playing','Chrome','YouTube'),{app:'x.exe',status:'Stopped',title:'',artist:'',album:''}]};
  assert.equal(nowPlayingMessage(status),'Now playing in Chrome: “Lo-fi beats” by YouTube.\nPaused in Spotify: “Song One” by Talby Fixture Band.');
  const {session}=fake({status});
  const r=await runMedia({type:'now-playing'},{session,host:{call:async()=>assert.fail('no window scan needed')}});
  assert.match(r.message,/^Now playing in Chrome/);validateActionResult('now-playing',r,{type:'now-playing'});
  // No session: the window titles still answer (players that don't share their media with Windows).
  const empty=fake({status:{outcome:'status',current:'',sessions:[]}});
  const fallback=await runMedia({type:'now-playing'},{session:empty.session,host:{call:async()=>({windows:[{app:'vlc',title:'holiday.mp4 - VLC media player'}]})}});
  assert.match(fallback.message,/VLC: holiday\.mp4/);
});

test('player names people know, from Windows’ app ids',()=>{
  assert.equal(appName('Spotify.exe'),'Spotify');assert.equal(appName('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'),'Spotify');
  assert.equal(appName('Chrome'),'Chrome');assert.equal(appName('MSEdge'),'Edge');assert.equal(appName('308046B0AF4A39CB'),'Firefox');
  assert.equal(appName('Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic'),'Media Player');assert.equal(appName('C:\\Tools\\TalbyMediaFixture.exe'),'TalbyMediaFixture');
  assert.equal(appName(''),'a player');
});

test('the Windows request is one fixed script; a player filter is data, never code',async()=>{
  assert.match(_script('pause',''),/TryPauseAsync/);assert.doesNotMatch(_script('pause',"'; Remove-Item x; '"),/Remove-Item/);
  await assert.rejects(mediaSession('pause',{platform:'linux'}),e=>e.unavailable);
  await assert.rejects(mediaSession('format-disk',{platform:'win32'}),/Unsupported/);
  await assert.rejects(mediaSession('pause',{app:'notepad',platform:'win32'}),/Unsupported player/);
  let seen;const r=await mediaSession('pause',{app:'browser',platform:'win32',runProcess:async(b,args)=>{seen=Buffer.from(args[3],'base64').toString('utf16le');return {stdout:'noise\r\n{"outcome":"paused","session":{"app":"Chrome","status":"Paused","title":"Lo-fi","artist":"YouTube","album":null}}\r\n'};}});
  assert.deepEqual(r,{outcome:'paused',session:{app:'Chrome',status:'Paused',title:'Lo-fi',artist:'YouTube',album:''}});assert.match(seen,/\$action='pause'/);
  await assert.rejects(mediaSession('next',{platform:'win32',runProcess:async()=>{throw new Error('killed');}}),e=>e.mayHaveRun&&!e.unavailable);
  await assert.rejects(mediaSession('status',{platform:'win32',runProcess:async()=>{throw new Error('killed');}}),e=>e.unavailable);
});

test('the pill shows the song Windows confirmed',()=>{
  const m=glance._parse.media;
  assert.deepEqual(m('Paused “Song One” by Talby Fixture Band in Spotify.'),{type:'media',caption:'Talby Fixture Band',title:'Song One',playing:false});
  assert.deepEqual(m('Now playing in Chrome: “Lo-fi beats” by YouTube.\nPaused in Spotify: “Song One”.'),{type:'media',caption:'YouTube',title:'Lo-fi beats',playing:true});
  assert.equal(m('Now playing “Song Two” in Spotify.').title,'Song Two');
});

test('“find a playlist for studying” searches music in the person’s player, never files or the AI',()=>{
  const {rememberPlayer,playerFollowup}=require('../src/core/player-followup.cjs');
  for(const [phrase,query] of [['Find a playlist for studying.','playlist for studying'],['Search for music to focus to','music to focus to'],['Find some jazz music','jazz music'],
    ['Recommend a chill playlist','chill playlist'],['Get some songs like Bohemian Rhapsody','songs like Bohemian Rhapsody']]){
    const intent=interpretRequest(phrase);assert.equal(intent.clarification?.kind,'player',phrase);
    assert.deepEqual(rememberPlayer({text:phrase,intent,preferred:'spotify'}).intent,{type:'spotify-find',query,play:true},phrase+' (Spotify remembered)');
    assert.deepEqual(playerFollowup(intent.clarification.slots.request,'YouTube',[]),{type:'search',site:'youtube',query},phrase+' (YouTube)');
  }
  assert.deepEqual(interpretRequest('Find lofi in Spotify'),{type:'spotify-find',query:'lofi',play:true},'a named player skips the question');
  assert.equal(interpretRequest('Find a playlist for studying on YouTube').site,'youtube');
  assert.equal(interpretRequest('Find my music folder').type,'files');assert.equal(interpretRequest('Find songs.xlsx').type,'files');
  assert.equal(interpretRequest('Search for flights to Paris').type,'search','not every search is music');
  assert.deepEqual(playerFollowup('Play some music','spotify',[]),{type:'spotify-media',action:'play'},'“some music” just resumes');
});
