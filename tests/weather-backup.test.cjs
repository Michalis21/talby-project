'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {runWeather,fromWttr,withBackup}=require('../src/core/weather.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

// A wttr.in answer in its real j1 shape: 3 days, 3-hourly.
function wttr(){
  const day=(date,rain)=>({date,maxtempC:'21',mintempC:'12',hourly:[0,300,600,900,1200,1500,1800,2100].map(t=>({time:String(t),tempC:String(12+t/300),chanceofrain:String(t>=1200&&t<1800?rain:0),chanceofsnow:'0',weatherCode:t>=1200&&t<1800&&rain>50?'302':'116'}))});
  return {nearest_area:[{areaName:[{value:'London'}],country:[{value:'United Kingdom'}]}],weather:[day('2026-12-02',10),day('2026-12-03',80),day('2026-12-04',0)]};
}
const ok=body=>({ok:true,status:200,json:async()=>body});
const dead=(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));

test('wttr.in answers are reshaped into the same forecast Talby reads from Open-Meteo',()=>{
  const {place,data}=fromWttr(wttr(),null);
  assert.deepEqual(place,{name:'London',country:'United Kingdom'});
  assert.equal(data.hourly.time.length,24);assert.equal(data.hourly.time[5],'2026-12-02T15:00');
  assert.deepEqual(data.daily.precipitation_probability_max,[10,80,0]);assert.equal(data.daily.weather_code[1],63);
  assert.throws(()=>fromWttr({weather:[]},null),/incomplete/);
  assert.throws(()=>fromWttr({nearest_area:[],weather:[{date:'x',hourly:[]}]},null),/incomplete/);
});

test('when Open-Meteo never answers, the backup answers within about 9 seconds and says where it came from',{timeout:15000},async()=>{
  const seen=new Set();const fetch=(url,o)=>{seen.add(new URL(url).host);return url.startsWith('https://wttr.in/')?Promise.resolve(ok(wttr())):dead(url,o);};
  const started=Date.now();
  const r=await runWeather(parseIntent('Will it rain in London tomorrow afternoon?'),{fetch,home:null,saveHome:async()=>{}});
  assert.ok(Date.now()-started<9500);
  assert.match(r.message,/^Yes, rain is likely\. Tomorrow afternoon in London, United Kingdom: chance of rain up to 80%/);
  assert.match(r.message,/Source: wttr\.in \(Open-Meteo didn’t answer\)\./);assert.equal(r.evidence.method,'wttr.in');
  assert.ok(seen.has('api.open-meteo.com')&&seen.has('wttr.in'));assert.equal(seen.has('geocoding-api.open-meteo.com'),false,'a well-known city needs no lookup');
});

test('an Open-Meteo server error moves to the backup at once; a saved city is asked by its position',async()=>{
  const asked=[];const fetch=async url=>{asked.push(url);return url.startsWith('https://wttr.in/')?ok(wttr()):{ok:false,status:503,json:async()=>({})};};
  const started=Date.now();
  const r=await runWeather(parseIntent('What is the weather today?'),{fetch,home:{name:'Home Town',country:'Greece',lat:37.98,lon:23.73},saveHome:async()=>{}});
  assert.ok(Date.now()-started<1000);assert.match(r.message,/^Today, Home Town, Greece:/);
  assert.ok(asked.some(u=>u==='https://wttr.in/37.98%2C23.73?format=j1'));
  const week=await runWeather(parseIntent('What is the weather this week in London?'),{fetch,home:null,saveHome:async()=>{}});
  assert.match(week.message,/^Next 3 days in London, United Kingdom:\n/);assert.equal(week.message.split('\n').length,5);
});

test('an unknown place or a cancel is the answer, and the backup is never asked',async()=>{
  const asked=[];const fetch=async url=>{asked.push(new URL(url).host);return ok(new URL(url).host==='geocoding-api.open-meteo.com'?{results:[]}:wttr());};
  await assert.rejects(runWeather(parseIntent('What is the weather in Qwertyville?'),{fetch,home:null,saveHome:async()=>{}}),/couldn’t find a place/);
  assert.deepEqual(asked,['geocoding-api.open-meteo.com']);
  await assert.rejects(withBackup(()=>Promise.reject(Object.assign(new Error('Task cancelled.'),{code:'network'})),async()=>'backup',{after:10,signal:AbortSignal.abort()}),/Task cancelled/);
});

test('when both services fail, the person gets one honest message',async()=>{
  const fetch=async()=>({ok:false,status:503,json:async()=>({})});
  await assert.rejects(runWeather(parseIntent('What is the weather in London today?'),{fetch,home:null,saveHome:async()=>{}}),/error \(503\)/);
});

test('the backup is asked for the place that was meant, not for its name',async()=>{
  const usa=wttr();usa.nearest_area=[{areaName:[{value:'Athens'}],country:[{value:'United States of America'}]}];
  const run=async(place,geo)=>{const asked=[];const fetch=async url=>{asked.push(url);const host=new URL(url).host;return host==='wttr.in'?ok(usa):host==='geocoding-api.open-meteo.com'?ok({results:[geo]}):{ok:false,status:503,json:async()=>({})};};
    return {asked,said:(await runWeather({type:'weather',op:'forecast',day:'today',question:'general',place},{fetch,home:null,saveHome:async()=>{}})).message};};
  const athens=await run('Athens');assert.match(athens.said,/^Today, Athens, Greece:/);assert.ok(athens.asked.includes('https://wttr.in/37.98%2C23.73?format=j1'));
  const small=await run('Nafplio',{name:'Nafplio',country:'Greece',latitude:37.57,longitude:22.81});assert.match(small.said,/^Today, Nafplio, Greece:/);assert.ok(small.asked.includes('https://wttr.in/37.57%2C22.81?format=j1'));
});

test('well-known cities are where they should be, and names shared by several cities are looked up',()=>{
  const {cityPlace,CITIES}=require('../src/core/city-places.cjs');
  assert.ok(CITIES.size>150);for(const p of CITIES.values())assert.ok(p.name&&p.country&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&Number.isFinite(p.lat)&&Number.isFinite(p.lon),p.name);
  assert.deepEqual({...cityPlace('são paulo')},{name:'Sao Paulo',country:'Brazil',lat:-23.55,lon:-46.64});assert.equal(cityPlace('ATHENS').country,'Greece');
  for(const name of ['Portland','Birmingham','Athens Georgia','Nafplio'])assert.equal(cityPlace(name),null,name);
});
