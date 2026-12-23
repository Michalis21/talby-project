'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const e=require('../src/core/every-day.cjs');
const {cleanRules,ruleText,listMessage,pickRules,same}=require('../src/core/rules.cjs');
const {restartRadio}=require('../src/core/radios.cjs');
const ALL=[0,1,2,3,4,5,6],WORK=[1,2,3,4,5];
const rule=text=>{const a=interpretRequest(text);return a.op==='add'&&a.topic==='rules'?a.rule:a;};
const is=(text,days,time,run)=>assert.deepEqual(rule(text),{on:'clock',days,time,run,every:true},text);
const after=(...said)=>interpretRequest(said.at(-1),{messages:said.slice(0,-1).map(text=>({role:'user',text}))});
const read=words=>interpretRequest(words,{messages:[]});

test('safe actions repeat, whichever way round they are said (CAT-A411)',()=>{
  is('Open Spotify every day at 9',ALL,'09:00','Open Spotify');
  is('Every weekday at 8:30 am, open Outlook',WORK,'08:30','Open Outlook');
  is('At 9 every day open Spotify',ALL,'09:00','Open Spotify');
  is('Open Teams on Mondays and Wednesdays at half past nine',[1,3],'09:30','Open Teams');
  is('Lock my PC every day at 6 pm',ALL,'18:00','Lock my PC');
  is('Hey Talby, can you please open YouTube every Saturday at noon?',[6],'12:00','Open YouTube');
  is('Each morning open Spotify and turn the volume to 30',ALL,'first','Open Spotify and turn the volume to 30');
});
test('the part of the day decides the hour',()=>{
  is('Turn on dark mode every evening at 8',ALL,'20:00','Turn on dark mode');
  is('Mute my PC every night at 11',ALL,'23:00','Mute my PC');
  for(const [words,period,want] of [['12','night','00:00'],['3','night','03:00'],['quarter to 9','','08:45'],['seven thirty','morning','07:30'],['12 am','','00:00'],['12 pm','','12:00'],['6 in the evening','','18:00'],['21:15','','21:15'],['2','afternoon','14:00']])assert.equal(e.clockTime(words,period).time,want,words);
  for(const bad of ['25','9:75','13 pm','x'])assert.equal(e.clockTime(bad),null,bad);
  assert.equal(interpretRequest('Remind me every evening at 8 to stretch').rule.time,'20:00');
  assert.equal(interpretRequest('Every night at 11 remind me to sleep').rule.time,'23:00');
  assert.equal(interpretRequest('Remind me every evening at 7 am to stretch').rule.time,'07:00');
  assert.equal(interpretRequest('Every evening at 8 tell me the weather').rule.time,'20:00');
});
test('a bare six is the evening, said out loud, and “6 am” puts it right',()=>{
  const guess=interpretRequest('Lock my PC every day at 6');assert.equal(guess.rule.time,'18:00');assert.equal(guess.guessed,true);
  assert.match(e.addedMessage(guess.rule,{guessed:true}),/at 18:00.*Say “6 am” if you meant the morning/);
  assert.equal(after('Lock my PC every day at 6','6 am').rule.time,'06:00');
  assert.equal(after('Lock my PC every day at 6','No, at six am').rule.time,'06:00');
});
test('nothing that can lose work repeats on its own, and the reminder offered instead works',()=>{
  const a=interpretRequest('Empty the recycle bin every Friday');assert.equal(a.type,'clarify');
  const offer=/“(Remind me[^”]+)”/.exec(a.message)[1];assert.equal(interpretRequest(offer).type,'recurring');
  for(const text of ['Close Chrome every night','Shut down my PC every day at 11 pm','Close Chrome every weekend'])assert.equal(interpretRequest(text).type,'clarify',text);
});
test('questions, reminders and scheduled answers keep their own way',()=>{
  assert.equal(interpretRequest('Every morning at 8 tell me the weather').type,'schedule');
  assert.equal(interpretRequest('Tell me the weather every morning at 8').rule.time,'08:00');
  assert.equal(interpretRequest('Read me the news every weekday').rule.freq,'weekdays');
  assert.equal(interpretRequest('Remind me every day at 9 to open Outlook').type,'recurring');
  for(const text of ['What should I do every day?','Tell me a joke every day','Do I need to open Outlook every day?'])assert.notEqual(interpretRequest(text).topic,'rules',text);
});
test('it runs once a day, on its days, and never on the spot',()=>{
  const wed=(h,m=0)=>new Date(2026,11,23,h,m),nine={id:'a',on:'clock',days:ALL,time:'09:00',run:'Open Spotify',every:true};
  assert.equal(e.begin(nine,wed(8)).last,undefined);assert.equal(e.begin(nine,wed(10)).last,'2026-12-23');
  assert.equal(e.firstDay(e.begin(nine,wed(8)),wed(8)),'today');assert.equal(e.firstDay(e.begin(nine,wed(10)),wed(10)),'tomorrow');
  assert.equal(e.firstDay({...nine,days:[1]},wed(8)),'on Monday');
  assert.deepEqual(e.dueNow([nine],{now:wed(8,59),read}).run,[]);
  const hit=e.dueNow([nine],{now:wed(9),read});assert.equal(hit.run.length,1);assert.deepEqual(hit.settled,['a']);
  assert.deepEqual(e.dueNow([{...nine,last:hit.today}],{now:wed(9,1),read}).run,[]);
  assert.deepEqual(e.dueNow([{...nine,days:[1]}],{now:wed(9),read}).settled,[]);
});
test('back late, it still opens what you wanted, but never locks or mutes late',()=>{
  const at=(h,m)=>new Date(2026,11,23,h,m),open={id:'a',on:'clock',days:ALL,time:'09:00',run:'Open Spotify',every:true},lock={...open,id:'b',run:'Lock my PC'};
  assert.deepEqual(e.dueNow([open],{now:at(9,40),here:false,read}),{run:[],settled:[],today:'2026-12-23'});
  assert.equal(e.dueNow([open],{now:at(9,40),here:true,read}).run.length,1);
  assert.deepEqual(e.dueNow([open],{now:at(11,30),read}),{run:[],settled:['a'],today:'2026-12-23'});
  assert.deepEqual(e.dueNow([lock],{now:at(9,40),read}),{run:[],settled:['b'],today:'2026-12-23'});
});
test('“every morning” means when you first sit down',()=>{
  const r={id:'a',on:'clock',days:ALL,time:'first',run:'Open Spotify',every:true},at=h=>new Date(2026,11,24,h);
  assert.equal(e.begin(r,at(10)).last,'2026-12-24');
  assert.equal(e.dueNow([r],{now:at(2)}).run.length,0);assert.equal(e.dueNow([r],{now:at(8),here:false}).run.length,0);
  assert.equal(e.dueNow([r],{now:at(8),here:true}).run.length,1);
  assert.match(e.addedMessage(e.begin(r,at(10)),{now:at(10)}),/^Every day, when you first use your PC, I’ll open Spotify, starting tomorrow\. Say “Stop that rule”/);
});
test('kept with the other rules, checked again when read from disk',()=>{
  const good={id:'a',on:'clock',days:WORK,time:'09:00',run:'Open Outlook',every:true,last:'2026-12-22'};
  assert.deepEqual(cleanRules([good]),[good]);
  for(const bad of [{days:[]},{days:[7]},{days:[1,1]},{days:'1'},{time:'9'},{time:'24:00'},{run:undefined,tell:'x'},{every:false}])assert.deepEqual(cleanRules([{...good,...bad}]),[],JSON.stringify(bad));
  assert.equal('last' in cleanRules([{...good,last:'x'}])[0],false);
  assert.equal(ruleText(good),'Every weekday at 09:00: open Outlook');assert.match(listMessage([good]),/1\. Every weekday at 09:00: open Outlook/);
  assert.equal(same(good,{...good,last:undefined}),true);assert.equal(same(good,{...good,time:'10:00'}),false);
  assert.equal(pickRules([good],interpretRequest('Stop opening Outlook every day').which).length,1);
});
test('show it once, then say when (CAT-A412)',()=>{
  assert.deepEqual(after('Open Outlook','Do that every weekday at 9').rule,{on:'clock',days:WORK,time:'09:00',run:'Open Outlook',every:true});
  assert.equal(after('Open Outlook please','And do that every morning').rule.time,'first');
  assert.deepEqual(after('Mute','Do that whenever I open Zoom').rule,{on:'app-open',app:'Zoom',run:'Mute',every:true});
  const wait=after('Open Spotify','Do that again in 20 minutes');assert.equal(wait.seconds,1200);assert.equal(wait.run,'Open Spotify');
  assert.equal(after('Close Chrome','Do that every day').type,'clarify');
  assert.equal(after('What is love?','Do that every day').type,'ai');
});
test('the opposite, later',()=>{
  const off=after('Turn on dark mode','Turn that off in an hour');assert.deepEqual([off.run,off.seconds,off.back],['Turn off dark mode',3600,true]);
  assert.equal(after('Turn off Bluetooth','Turn it back on in an hour').run,'Turn on Bluetooth');
  assert.deepEqual(after('Pause the music','Resume when the timer ends').rule,{on:'timer',run:'Resume',every:false});
  assert.notEqual(after('Turn on dark mode','Turn it on in an hour').run,'Turn off dark mode');
  assert.equal(after('Who is Einstein?','Put it back in an hour').type==='timer',false);
});
test('more, less and too much find the right level (CAT-A413)',()=>{
  const step=(...said)=>{const a=after(...said);return [a.control,a.step];};
  assert.deepEqual(step('Louder','More'),['volume-up',10]);assert.deepEqual(step('Louder','A bit more'),['volume-up',5]);
  assert.deepEqual(step('Louder','Too much'),['volume-down',5]);assert.deepEqual(step('Louder','More','Too much','A bit more'),['volume-up',2]);
  assert.deepEqual(step('Quieter','More'),['volume-down',10]);assert.deepEqual(step('Quieter','Too much'),['volume-up',5]);
  assert.deepEqual(step('Set the volume to 40','A lot more'),['volume-up',20]);
  assert.deepEqual(step('Make it brighter','That’s too much'),['brightness-down',5]);
  assert.deepEqual(after('Scroll down','More'),{type:'keys',scroll:'down',repeat:3});assert.equal(after('Zoom in','Too much').combo,'ctrl+minus');
  assert.equal(after('Rewind 30 seconds','More').by,-30);
  assert.equal(after('Who is Einstein?','More').type,'ai');assert.equal(after('Louder','Tell me more about Einstein').type,'ai');
});
test('off and on again waits until the internet is really back (CAT-A414)',async()=>{
  for(const text of ['Restart my Wi-Fi','Turn wifi off and on again','Reconnect the wifi'])assert.deepEqual(interpretRequest(text),{type:'system',control:'wifi-settings',state:'restart'},text);
  assert.equal(interpretRequest('Restart Bluetooth').control,'bluetooth-settings');assert.throws(()=>require('../src/core/system-controls.cjs').validateSystemStep({type:'system',control:'dark-mode',state:'restart'}));
  let clock=0;const calls=[],wait=async ms=>{clock+=ms;},now=()=>clock;
  const radio=(before='On')=>async(kind,state)=>{calls.push(state);return {found:true,access:'Allowed',before,state:state==='on'?'On':'Off'};};
  let looks=0;const r=await restartRadio('wifi',{setRadio:radio(),wait,now,online:async()=>++looks>3});
  assert.match(r.message,/back online\. That took 3 seconds/);assert.deepEqual(calls,['off','on']);
  assert.match((await restartRadio('wifi',{setRadio:radio(),wait,now,online:async()=>false})).message,/isn’t online yet/);
  assert.match((await restartRadio('bluetooth',{setRadio:radio('Off'),wait,now})).message,/was off, so I turned it on/);
  assert.match((await restartRadio('wifi',{setRadio:async()=>({found:false}),wait,now})).why,/no Wi-Fi radio/);
  // Once it is off, nothing may leave it off: a lost answer or a cancel still switches it on.
  const back=[];await assert.rejects(restartRadio('wifi',{setRadio:async(k,s)=>{back.push(s);if(s==='off')throw new Error('Cancelled');return {};},signal:AbortSignal.abort(),wait,now}));assert.deepEqual(back,['off','on']);
});
test('the next meeting, asked in short',()=>{for(const text of ['How long until my meeting?','How long till the next meeting?'])assert.deepEqual(interpretRequest(text),{type:'calendar',op:'list',span:'next'},text);});
