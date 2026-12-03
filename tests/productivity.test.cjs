'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const P=require('../src/core/productivity.cjs');
const {runWeather,parseWeatherCommand}=require('../src/core/weather.cjs');
const {runMedia,playingFrom}=require('../src/core/media-controls.cjs');
const {validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

const NOW=new Date(2026,10,28,13,0); // Saturday 28 November 2026, 13:00

test('dates people say for deadlines',()=>{
  const cases={'today':'2026-11-28','tomorrow':'2026-11-29','next Wednesday':'2026-12-02','Friday':'2026-12-04','Saturday':'2026-12-05','in 2 weeks':'2026-12-12','in three days':'2026-12-01',
    'December 5':'2026-12-05','5 December':'2026-12-05','5/12':'2026-12-05','3 March':'2027-03-03','αύριο':'2026-11-29','την Παρασκευή':'2026-12-04','μεθαύριο':'2026-11-30','2026-12-24':'2026-12-24'};
  for(const [text,want] of Object.entries(cases))assert.equal(P.dueDate(text,NOW),want,text);
  for(const text of ['someday','31/2','the moon'])assert.equal(P.dueDate(text,NOW),null,text);
});

test('English and Greek task requests',()=>{
  const cases=[
    ['Add finish the Talby design to my tasks.',{type:'task',op:'add',title:'finish the Talby design'}],
    ['Mark that task as finished.',{type:'task',op:'done',ref:'last'}],['Mark call Anna as done',{type:'task',op:'done',ref:'call Anna'}],
    ['Show me everything overdue.',{type:'task',op:'list',filter:'overdue'}],['Show my tasks',{type:'task',op:'list',filter:'open'}],
    ['Which three tasks should I do first?',{type:'task',op:'prioritize',count:3}],
    ['Πρόσθεσε στις εργασίες μου να τελειώσω το σχέδιο',{type:'task',op:'add',title:'τελειώσω το σχέδιο'}],
    ['Σημείωσε την εργασία ως ολοκληρωμένη',{type:'task',op:'done',ref:'last'}],['Δείξε μου τις εκπρόθεσμες εργασίες',{type:'task',op:'list',filter:'overdue'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  const due=parseIntent('Set the deadline for next Wednesday.');assert.equal(due.op,'due');assert.equal(due.ref,'last');assert.match(due.due,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(P.parseTaskCommand('Add submit the report by next Friday to my tasks',NOW).due,'2026-12-04');
  assert.equal(parseIntent('Save a note: buy milk').type,'note');
});

test('a task list that adds, dates, completes and ranks honestly',()=>{
  let s={tasks:[],lastId:null};
  const run=a=>{const r=P.runTask(a,{...s,now:NOW});s={tasks:r.tasks,lastId:r.lastId};return r;};
  run({type:'task',op:'add',title:'write intro'});
  run({type:'task',op:'add',title:'pay rent',due:'2026-11-25'});
  run({type:'task',op:'add',title:'call Anna'});
  let r=run({type:'task',op:'due',ref:'last',due:'2026-12-02'});assert.match(r.message,/call Anna.*due/);
  r=run({type:'task',op:'list',filter:'overdue'});assert.match(r.message,/pay rent/);assert.doesNotMatch(r.message,/write intro|call Anna/);
  r=run({type:'task',op:'prioritize',count:3});
  assert.deepEqual(r.message.split('\n').slice(1).map(l=>l.replace(/^\d\. /,'').split(' ·')[0]),['pay rent','call Anna','write intro']);
  assert.match(r.message,/ordered by deadline/);
  r=run({type:'task',op:'done',ref:'rent'});assert.match(r.message,/pay rent.*2 open tasks left/);
  assert.throws(()=>run({type:'task',op:'done',ref:'missing'}),/couldn’t find/);
  run({type:'task',op:'add',title:'call Bob'});
  assert.throws(()=>run({type:'task',op:'done',ref:'call'}),e=>e.code==='clarify');
  assert.throws(()=>P.runTask({type:'task',op:'done',ref:'last'},{tasks:[],now:NOW}),/no tasks yet/);
});

test('repeating reminders',()=>{
  assert.deepEqual(parseIntent('Remind me every Sunday to review my week.'),{type:'recurring',op:'add',text:'review my week',rule:{freq:'weekly',time:'10:00',weekday:0}});
  assert.deepEqual(parseIntent('Remind me every day at 9 am to stretch'),{type:'recurring',op:'add',text:'stretch',rule:{freq:'daily',time:'09:00'}});
  assert.deepEqual(parseIntent('Every weekday at 8:30 remind me to check email'),{type:'recurring',op:'add',text:'check email',rule:{freq:'weekdays',time:'08:30'}});
  assert.equal(parseIntent('Υπενθύμισέ μου κάθε Κυριακή να ελέγξω την εβδομάδα').rule.weekday,0);
  assert.equal(parseIntent('Remind me in 5 minutes to call').type,'timer');
  // Next times: Sunday 10:00 after Saturday 13:00 is tomorrow; weekdays skip the weekend.
  assert.equal(new Date(P.nextOccurrence({freq:'weekly',weekday:0,time:'10:00'},NOW)).toString(),new Date(2026,10,29,10,0).toString());
  assert.equal(new Date(P.nextOccurrence({freq:'weekdays',time:'08:30'},NOW)).toString(),new Date(2026,10,30,8,30).toString());
  assert.equal(new Date(P.nextOccurrence({freq:'daily',time:'09:00'},NOW)).toString(),new Date(2026,10,29,9,0).toString());
  let r=P.runRecurring({type:'recurring',op:'add',text:'review my week',rule:{freq:'weekly',weekday:0,time:'10:00'}},{reminders:[],now:NOW});
  assert.equal(r.reminders.length,1);assert.match(r.message,/every Sunday at 10:00.*needs to be running/);
  // It fires once when due, then moves to the following week.
  const due=P.dueReminders(r.reminders,new Date(2026,10,29,10,0,5));assert.equal(due.fired.length,1);
  assert.equal(new Date(due.reminders[0].next).toString(),new Date(2026,11,6,10,0).toString());
  assert.equal(P.dueReminders(due.reminders,new Date(2026,10,29,10,1)).fired.length,0);
  const stopped=P.runRecurring({type:'recurring',op:'stop',match:'review'},{reminders:r.reminders,now:NOW});assert.equal(stopped.reminders.length,0);
  assert.throws(()=>validatePlanStep({type:'recurring',op:'add',text:'x',rule:{freq:'hourly',time:'09:00'}}));
  assert.throws(()=>validatePlanStep({type:'recurring',op:'add',text:'x',rule:{freq:'daily',time:'25:00'}}));
});

test('snippets and repeat',()=>{
  assert.deepEqual(parseIntent('Save the copied text as my email intro snippet'),{type:'snippet',op:'save',name:'email intro',source:'clipboard'});
  assert.deepEqual(parseIntent('Copy my email intro snippet'),{type:'snippet',op:'use',name:'email intro'});
  assert.deepEqual(parseIntent('Show my snippets'),{type:'snippet',op:'list'});
  assert.deepEqual(parseIntent('Repeat that.'),{type:'repeat'});assert.deepEqual(parseIntent('Επανάλαβε'),{type:'repeat'});
  assert.throws(()=>validatePlanStep({type:'snippet',op:'save',name:'x',source:'web'}));
});

test('saved profile data is cleaned on load',()=>{
  assert.equal(P.cleanTasks([{id:'a',title:'x',done:false,createdAt:1},{id:5},null,{id:'b',title:'y',done:'no',createdAt:1}]).length,1);
  assert.equal(P.cleanReminders([{id:'a',text:'x',rule:{freq:'daily',time:'09:00'},next:5},{id:'b',text:'x',rule:{freq:'hourly',time:'09:00'},next:5}]).length,1);
});

// ---- Weather (with a stand-in for the Open-Meteo service) ----
function fakeFetch(calls){
  const day=i=>`2026-11-${28+i}`;
  return async url=>{calls.push(url);
    if(url.includes('geocoding'))return {ok:true,json:async()=>url.includes('Nowhere')?{}:{results:[{name:'Athens',country:'Greece',latitude:37.98,longitude:23.72}]}};
    const hours=[];for(let d=0;d<2;d++)for(let h=0;h<24;h++)hours.push(`${day(d)}T${String(h).padStart(2,'0')}:00`);
    return {ok:true,json:async()=>({daily:{time:[0,1,2,3,4,5,6].map(i=>`2026-${i<3?'11':'12'}-${String(i<3?28+i:i-2).padStart(2,'0')}`),weather_code:[1,63,3,3,0,0,61],temperature_2m_max:[18,15,14,16,17,18,13],temperature_2m_min:[9,10,8,7,8,9,6],precipitation_probability_max:[5,80,20,10,0,0,60]},
      hourly:{time:hours,temperature_2m:hours.map((_,i)=>10+(i%24)/3),precipitation_probability:hours.map(x=>x.startsWith('2026-11-29')&&+x.slice(11,13)>=12&&+x.slice(11,13)<18?85:5),weather_code:hours.map(x=>x.startsWith('2026-11-29')&&+x.slice(11,13)>=12?63:1)}})};
  };
}

test('weather requests in English and Greek',()=>{
  assert.deepEqual(parseIntent("What's the weather today?"),{type:'weather',op:'forecast',day:'today',question:'general'});
  assert.deepEqual(parseIntent('Will it rain tomorrow afternoon?'),{type:'weather',op:'forecast',day:'tomorrow',question:'rain',part:'afternoon'});
  assert.equal(parseIntent('Καιρός στην Αθήνα').place,'Αθήνα');
  assert.equal(parseIntent('Θα βρέξει αύριο στη Θεσσαλονίκη;').question,'rain');
  assert.deepEqual(parseIntent('My city is Athens'),{type:'weather',op:'home',place:'Athens'});
  for(const text of ['I am cold','Write a poem about rain','What is rain'])assert.equal(parseWeatherCommand(text),null,text);
});

test('the forecast answers the question asked, from the service data',async()=>{
  const calls=[],fetch=fakeFetch(calls),home={name:'Athens',country:'Greece',lat:37.98,lon:23.72};
  let r=await runWeather({type:'weather',op:'forecast',day:'tomorrow',question:'rain',part:'afternoon'},{fetch,home});
  assert.match(r.message,/^Yes, rain is likely\. Tomorrow afternoon in Athens, Greece: chance of rain up to 85%, rain/);
  assert.match(r.message,/Source: Open-Meteo/);assert.equal(calls.length,1);assert.match(calls[0],/latitude=37\.98&longitude=23\.72/);
  validateActionResult('weather',r,{type:'weather',op:'forecast',day:'tomorrow',question:'rain',part:'afternoon'});
  r=await runWeather({type:'weather',op:'forecast',day:'today',question:'rain'},{fetch,home});assert.match(r.message,/^Rain is unlikely/);
  r=await runWeather({type:'weather',op:'forecast',day:'week',question:'general'},{fetch,home});assert.equal(r.message.split('\n').length,9);
  r=await runWeather({type:'weather',op:'forecast',day:'tomorrow',question:'rain'},{fetch,home,greek:true});assert.match(r.message,/^Ναι, πιθανότατα θα βρέξει/);
  // A named place is looked up; only its name goes to the geocoder.
  const named=[];await runWeather({type:'weather',op:'forecast',day:'today',question:'general',place:'Athens'},{fetch:fakeFetch(named),home:null});
  assert.match(named[0],/geocoding-api\.open-meteo\.com\/v1\/search\?count=1&format=json&language=en&name=Athens$/);
});

test('no place, an unknown place, or no internet are said plainly',async()=>{
  await assert.rejects(runWeather({type:'weather',op:'forecast',day:'today',question:'general'},{fetch:fakeFetch([]),home:null}),e=>e.code==='clarify'&&/My city is Athens/.test(e.message));
  await assert.rejects(runWeather({type:'weather',op:'forecast',day:'today',question:'general',place:'Nowhere'},{fetch:fakeFetch([]),home:null}),/couldn’t find a place/);
  await assert.rejects(runWeather({type:'weather',op:'forecast',day:'today',question:'general',place:'Athens'},{fetch:async()=>{throw new Error('offline');},home:null}),e=>/didn’t answer/.test(e.message)&&e.notStarted);
  let saved=null;const r=await runWeather({type:'weather',op:'home',place:'Athens'},{fetch:fakeFetch([]),saveHome:async p=>{saved=p;}});
  assert.equal(saved.name,'Athens');assert.match(r.message,/Athens, Greece/);
});

// ---- Media ----
test('media keys for videos and podcasts; music keeps its own flow',async()=>{
  assert.deepEqual(parseIntent('Pause the video.'),{type:'media',key:'pause'});
  assert.deepEqual(parseIntent('Resume the video'),{type:'media',key:'play'});
  assert.deepEqual(parseIntent('Pause my music.'),{type:'media',key:'pause'});
  assert.deepEqual(parseIntent('Continue the music'),{type:'media',key:'play'});
  assert.deepEqual(parseIntent('Play the next song.'),{type:'media',key:'next'});
  assert.deepEqual(parseIntent('Παύσε το βίντεο'),{type:'media',key:'pause'});
  assert.deepEqual(parseIntent("What's playing right now?"),{type:'now-playing'});
  assert.notEqual(parseIntent('Pause Spotify').type,'media');
  // No media session on this Windows: the media key is pressed and reported as a handoff.
  const calls=[];const host={call:async p=>{calls.push(p);return {sent:true};}};
  const r=await runMedia({type:'media',key:'pause'},{host,sessions:async()=>({unsupported:true,sessions:[]})});
  assert.deepEqual(calls,[{action:'media',key:'play-pause'}]);assert.equal(r.evidence.state,'handoff');assert.match(r.message,/doesn’t confirm/);
  validateActionResult('media',r,{type:'media',key:'pause'});
  assert.match(actionReview({type:'media',key:'next'}).data,/next/);
});

test('media sessions: any player is controlled and the new state is confirmed',async()=>{
  const {describeControl,appName}=require('../src/core/media-session.cjs');
  const song={app:'Chrome',title:'Lo-fi beats',artist:'ChilledCow',status:'Playing',chosen:true,canPause:true,canPlay:true,canNext:true};
  const host={call:async()=>{throw new Error('media key must not be pressed when the session answered');}};
  const paused=await runMedia({type:'media',key:'pause'},{host,sessions:async key=>{assert.equal(key,'pause');return {sessions:[song],outcome:'confirmed',want:'pause',before:song,after:{...song,status:'Paused'}};}});
  assert.equal(paused.message,'Paused “Lo-fi beats” by ChilledCow in Chrome.');assert.equal(paused.evidence.state,'verified');
  validateActionResult('media',paused,{type:'media',key:'pause'});
  const next=await runMedia({type:'media',key:'next'},{host,sessions:async()=>({outcome:'confirmed',want:'next',before:song,after:{...song,title:'Rain',artist:'Kyoto'}})});
  assert.equal(next.message,'Skipped to the next track in Chrome: now “Rain” by Kyoto.');
  const already=await runMedia({type:'media',key:'pause'},{host,sessions:async()=>({outcome:'already-paused',want:'pause',before:{...song,status:'Paused'}})});
  assert.equal(already.committed,false);assert.match(already.message,/nothing to pause/);validateActionResult('media',already,{type:'media',key:'pause'});
  const declined=await runMedia({type:'media',key:'next'},{host,sessions:async()=>({outcome:'unavailable',want:'next',before:{...song,canNext:false}})});
  assert.match(declined.message,/doesn’t allow that/);assert.equal(declined.committed,false);
  const slow=await runMedia({type:'media',key:'play'},{host,sessions:async()=>({outcome:'accepted',want:'play',before:{...song,status:'Paused'},after:{...song,status:'Paused'}})});
  assert.equal(slow.evidence.state,'handoff');assert.match(slow.message,/hasn’t shown the change/);
  // A failing session lookup falls back to the media key instead of failing the request.
  const calls=[];const r=await runMedia({type:'media',key:'next'},{host:{call:async p=>{calls.push(p);return {};}},sessions:async()=>{throw new Error('boom');}});
  assert.deepEqual(calls,[{action:'media',key:'next'}]);assert.equal(r.evidence.method,'media-key');
  // Friendly app names, including Store ids and unknown players.
  assert.equal(appName('Spotify.exe'),'Spotify');assert.equal(appName('MSEdge'),'Edge');assert.equal(appName('308046B0AF4A39CB'),'Firefox');
  assert.equal(appName('Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic'),'Media Player');assert.equal(appName('C:\\Tools\\Strawberry.exe'),'Strawberry');assert.equal(appName(''),'a player');
  assert.equal(describeControl({unsupported:true}),null);assert.equal(describeControl({outcome:'no-session',sessions:[]}),null);
});

test('what’s playing comes from media sessions, then window titles; private titles are ignored',async()=>{
  const windows=[{app:'Spotify',title:'Daft Punk - One More Time'},{app:'chrome',title:'Lo-fi beats - YouTube - Google Chrome'},{app:'chrome',title:'Inbox (3) - private'},{app:'Code',title:'secret.js'},{app:'vlc',title:'holiday.mp4 - VLC media player'}];
  assert.deepEqual(playingFrom(windows),['Spotify: Daft Punk - One More Time','YouTube in the browser: Lo-fi beats','VLC: holiday.mp4']);
  assert.deepEqual(playingFrom([{app:'Spotify',title:'Spotify Premium'}]),[]);
  const none=async()=>({unsupported:true,sessions:[]});
  const r=await runMedia({type:'now-playing'},{host:{call:async()=>({windows})},sessions:none});
  assert.doesNotMatch(r.message,/Inbox|secret/);validateActionResult('now-playing',r,{type:'now-playing'});
  const sessions=async key=>{assert.equal(key,'read');return {sessions:[{app:'Spotify',title:'One More Time',artist:'Daft Punk',status:'Paused'},{app:'Edge',title:'Podcast 12',artist:'',status:'Playing'},{app:'Chrome',title:'',artist:'',status:'Paused'}]};};
  const s=await runMedia({type:'now-playing'},{host:{call:async()=>{throw new Error('windows not needed');}},sessions});
  assert.equal(s.message,'Playing now:\n“Podcast 12” in Edge\n“One More Time” by Daft Punk in Spotify (paused)');validateActionResult('now-playing',s,{type:'now-playing'});
  const empty=await runMedia({type:'now-playing'},{host:{call:async()=>({windows:[]})},sessions:async()=>({sessions:[]})});
  assert.match(empty.message,/^Nothing is playing right now/);
});

test('repeating reminders answer in the person’s terms but keep their exact words',()=>{
  const now=new Date(2026,10,28,8);
  const add=text=>P.runRecurring(parseIntent(text),{reminders:[],now});
  const week=add('Remind me every Sunday to review my week.');
  assert.match(week.message,/to review your week\./);assert.equal(week.reminders[0].text,'review my week');
  assert.match(add('Remind me every Friday to call Mike and tell him I’m late').message,/tell him you’re late\./);
  assert.match(add('Remind me every Monday to check the mail').message,/to check the mail\./);
  const stopped=P.runRecurring(parseIntent('Stop the reminder to review my week'),{reminders:week.reminders,now});
  assert.match(stopped.message,/^Stopped the reminder to review your week/);assert.equal(stopped.reminders.length,0);
});

test('everyday music and timer wording reaches a real action instead of the AI',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');const {playerFollowup}=require('../src/core/player-followup.cjs');
  assert.deepEqual(parseIntent('Mute the music'),{type:'system',control:'mute'});
  assert.deepEqual(parseIntent('Unmute my music'),{type:'system',control:'unmute'});
  assert.deepEqual(parseIntent('Set music volume to 30'),{type:'system',control:'volume-set',level:30});
  assert.deepEqual(parseIntent('Clear all timers'),{type:'timer-cancel',all:true});
  assert.deepEqual(parseIntent('Cancel all my timers'),{type:'timer-cancel',all:true});
  // "Find a playlist" is a music request: it asks for (or reuses) the player and opens a search, without autoplay.
  assert.equal(interpretRequest('Find a playlist for studying.',{messages:[]}).clarification.kind,'player');
  assert.deepEqual(playerFollowup('Find a playlist for studying.','spotify',[]),{type:'spotify-find',query:'playlist for studying',play:false});
  assert.deepEqual(playerFollowup('Find me some chill music','youtube',[]),{type:'search',site:'youtube',query:'chill music'});
  assert.deepEqual(playerFollowup('Play Bohemian Rhapsody','spotify',[]),{type:'spotify-find',query:'Bohemian Rhapsody',play:true});
  // Knowledge questions that merely mention music stay with the AI.
  assert.equal(interpretRequest('Find out the music history of Greece',{messages:[]}).type,'ai');
});

test('a snippet saved "called" or "named" something keeps just the name',()=>{
  assert.deepEqual(parseIntent('Save this as a snippet called greeting'),{type:'snippet',op:'save',name:'greeting',source:'clipboard'});
  assert.deepEqual(parseIntent('Save this as a snippet named sign off'),{type:'snippet',op:'save',name:'sign off',source:'clipboard'});
});

test('alarms, reminders and focus sessions in everyday words',()=>{
  for(const t of ['Stop the alarm','Dismiss the alarm','Silence the alarm'])assert.deepEqual(parseIntent(t),{type:'timer-cancel',all:false,alarm:true},t);
  for(const t of ['List my reminders','What reminders do I have','Show reminders','What are my reminders'])assert.deepEqual(parseIntent(t),{type:'timer-list'},t);
  assert.deepEqual(parseIntent('Focus for 25 minutes'),{type:'timer',seconds:1500,label:'Focus session'});
  assert.deepEqual(parseIntent('Focus mode for 1 hour'),{type:'timer',seconds:3600,label:'Focus session'});
  assert.notEqual(parseIntent('Focus for real').type,'timer');
});
