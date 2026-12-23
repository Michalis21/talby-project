'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runEject,readDrives,ejectScript}=require('../src/core/eject.cjs');
const {whichScreen,mouseMessage,HTML}=require('../src/core/find-mouse.cjs');
const {validateWeatherStep,runWeather}=require('../src/core/weather.cjs');
const {glance}=require('../src/core/ask-ahead.cjs');
const topic=text=>{const a=interpretRequest(text);return a.topic||a.type;};

test('ejecting a drive is asked in many ways, and never means a file or a note',()=>{
  for(const text of ['Eject my USB stick','Safely remove the flash drive','Can you eject the SD card?','Eject drive E','Can I remove the USB now?'])assert.equal(topic(text),'eject',text);
  assert.equal(interpretRequest('eject e:').letter,'E');
  for(const text of ['Remove the drive','Remove USB from my notes','What is a USB drive?','Eject'])assert.notEqual(topic(text),'eject',text);
});
test('a drive is safe only when Windows no longer lists it',async()=>{
  const one='{"letter":"E","name":"PHOTOS","size":1000}',two='[{"letter":"E","name":"PHOTOS","size":1},{"letter":"F","name":"","size":1}]';
  const go=async(list,after,intent={})=>{const seen=[];return [await runEject(intent,{platform:'win32',run:async(_file,args)=>{seen.push(args.at(-1));return seen.length===1?list:after;}}),seen.length];};
  assert.deepEqual(await go(one,'gone\r\n'),['It’s safe to take out “PHOTOS” (E:) now.',2]);
  assert.match((await go(one,'there'))[0],/couldn’t eject “PHOTOS” \(E:\).*Don’t pull it out yet/);
  assert.deepEqual(await go(two,'gone'),['Which one? I see “PHOTOS” (E:) and the drive F:. Say “Eject drive E”.',1]);
  assert.equal((await go(two,'gone',{letter:'F'}))[0],'It’s safe to take out the drive F: now.');
  const [refused,calls]=await go(one,'gone',{letter:'C'});assert.match(refused,/^C: isn’t a USB stick/);assert.equal(calls,1,'the system drive is never touched');
  assert.match((await go('','gone'))[0],/don’t see a USB stick/);assert.match((await go('','gone',{ask:true}))[0],/^Yes\./);
  const [asked,looks]=await go(one,'gone',{ask:true});assert.match(asked,/^Not yet\. “PHOTOS” \(E:\) is still connected/);assert.equal(looks,1,'a question ejects nothing');
  await assert.rejects(go('not json','gone'),/didn’t list the drives/);
  assert.deepEqual(readDrives('[{"letter":"E\'; rm","name":"x"},{"letter":"G","name":"a\\u0007b"}]'),[{letter:'G',name:'ab'}]);assert.match(ejectScript('E'),/^\$d='E:'/);
});
test('finding the mouse says which screen it is on, and moves less for people who ask for that',()=>{
  for(const text of ['Where’s my mouse?','Find my cursor','I lost my pointer','Where did my mouse go?'])assert.equal(topic(text),'find-mouse',text);
  assert.notEqual(topic('Find my mouse settings'),'find-mouse');
  const at=(x,y)=>({bounds:{x,y,width:100,height:100}});
  assert.equal(whichScreen({x:5,y:5},[at(0,0)]),'');assert.equal(whichScreen({x:150,y:5},[at(100,0),at(0,0)]),'right');assert.equal(whichScreen({x:5,y:-50},[at(0,0),at(0,-100)]),'top');assert.equal(whichScreen({x:150,y:5},[at(0,0),at(100,0),at(200,0)]),'middle');
  assert.equal(mouseMessage({x:5,y:5},[at(0,0),at(100,0)]),'It’s on your left screen. Look for the rings.');assert.match(HTML,/prefers-reduced-motion/);
});
// One day, hour by hour, in a place two hours ahead of UTC.
function forecast(temp,rain,code,offset=7200){
  const time=[],daily=['2026-12-22','2026-12-23'];for(const day of daily)for(let h=0;h<24;h++)time.push(`${day}T${String(h).padStart(2,'0')}:00`);const all=f=>time.map(t=>f(+t.slice(11,13)));
  return {...(offset===null?{}:{utc_offset_seconds:offset}),hourly:{time,temperature_2m:all(temp),precipitation_probability:all(rain),weather_code:all(code)},daily:{time:daily,sunrise:daily.map(d=>d+'T07:30'),sunset:daily.map(d=>d+'T17:10'),weather_code:[3,3],temperature_2m_max:[1,1],temperature_2m_min:[1,1],precipitation_probability_max:[1,1]}};
}
const home={name:'Athens',country:'Greece',lat:38,lon:23.7};
async function ask(text,data,t){
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,22,16,30)}); // 18:30 there
  try{return (await runWeather(interpretRequest(text),{home,saveHome:async()=>{},fetch:async()=>new Response(JSON.stringify(data))})).message.split('\n')[0];}finally{t.mock.timers.reset();}
}
test('“Do I need a jacket?” gets a yes or a no, and the forecast behind it',async t=>{
  const cold=forecast(()=>9,()=>10,()=>3),warm=forecast(()=>26,()=>0,()=>0),wet=forecast(()=>9,()=>80,()=>61),snow=forecast(()=>-1,()=>80,()=>73);
  assert.equal(await ask('Do I need a jacket?',cold,t),'Yes, take a jacket. Today in Athens, Greece: overcast, 9°C.');
  assert.match(await ask('Do I need a jacket?',warm,t),/^No, you won’t need one\./);assert.match(await ask('What should I wear today?',wet,t),/^Wear a jacket\. Take an umbrella too\./);
  assert.match(await ask('What should I wear tomorrow?',snow,t),/^Wear a warm coat\. Snow is on the way/);assert.match(await ask('Should I bring sunglasses?',cold,t),/^You probably won’t/);assert.match(await ask('Is it shorts weather?',warm,t),/^Yes/);
  assert.equal(glance(interpretRequest('Do I need a jacket?'),{message:'Yes, take a jacket. Today in Athens, Greece: overcast, 9°C.',evidence:{state:'verified'}}).label,'Yes, take a jacket');
  for(const text of ['Should I wear a tie?','What should I wear to a wedding?','Do I need a visa?','Should I take a break?'])assert.notEqual(interpretRequest(text).type,'weather',text);
  assert.throws(()=>validateWeatherStep({type:'weather',op:'forecast',day:'today',question:'clothes'}),/Invalid/);assert.throws(()=>validateWeatherStep({type:'weather',op:'forecast',day:'today',question:'rain',item:'coat'}),/Invalid/);
});
test('in the evening, “today” is what is left of it, with the temperature now',async t=>{
  // Rain in the morning, 20° at noon, 8° in the evening.
  const data=forecast(h=>h<12?12:h<18?20:8,h=>h<12?90:5,h=>h<12?61:1);
  assert.match(await ask('Will it rain today?',data,t),/^Rain is unlikely/);
  assert.match(await ask('What’s the weather?',data,t),/^Today, Athens, Greece: .*, 8°C, now 8°C, chance of rain up to 5%\.$/);
  assert.match(await ask('Will it rain tomorrow?',data,t),/^Yes, rain is likely/);
  // The backup service doesn't say which hour it is there: the whole day, as before.
  assert.match(await ask('Will it rain today?',{...data,utc_offset_seconds:undefined},t),/^Yes, rain is likely/);
});
test('more everyday wordings',()=>{
  assert.equal(interpretRequest('What time does it get dark?').question,'sun');assert.equal(interpretRequest('Focus time').label,'Focus session');assert.deepEqual(interpretRequest('How many windows are open?'),{type:'window',op:'list'});assert.equal(interpretRequest('Focus Chrome').op,'focus');
});
