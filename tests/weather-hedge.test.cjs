'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {getJSON}=require('../src/core/weather.cjs');
const ok=body=>({ok:true,status:200,json:async()=>body});
// A fetch whose nth call answers after delays[n] ms (or fails when the delay is an Error).
function fake(plan){
  const calls=[];
  const fn=(url,{signal})=>{const n=calls.length;calls.push({url,signal});const step=plan[n];
    return new Promise((resolve,reject)=>{
      if(step instanceof Error)return setTimeout(()=>reject(step),1);
      const t=setTimeout(()=>resolve(ok({n})),step);
      signal.addEventListener('abort',()=>{clearTimeout(t);reject(signal.reason);},{once:true});
    });};
  return {fn,calls};
}

test('a fast answer is used as is, with one request',async()=>{
  const f=fake([5]);assert.deepEqual(await getJSON(f.fn,'u',undefined,{hedgeMs:50,limitMs:500}),{n:0});assert.equal(f.calls.length,1);
});
test('a slow first answer is overtaken by a second request, and the slow one is stopped',async()=>{
  const f=fake([400,5]);const started=Date.now();
  assert.deepEqual(await getJSON(f.fn,'u',undefined,{hedgeMs:30,limitMs:1000}),{n:1});
  assert.ok(Date.now()-started<300);assert.equal(f.calls.length,2);assert.equal(f.calls[0].signal.aborted,true);
});
test('a dropped connection is retried once at once',async()=>{
  const f=fake([new TypeError('fetch failed'),5]);assert.deepEqual(await getJSON(f.fn,'u',undefined,{hedgeMs:1000,limitMs:1000}),{n:1});
});
test('two failures, or no answer in time, give one honest message',async()=>{
  await assert.rejects(getJSON(fake([new TypeError('x'),new TypeError('y')]).fn,'u',undefined,{hedgeMs:1000,limitMs:1000}),e=>e.code==='network'&&/didn’t answer/.test(e.message));
  await assert.rejects(getJSON(fake([5000,5000]).fn,'u',undefined,{hedgeMs:20,limitMs:80}),e=>e.code==='network'&&e.notStarted);
});
test('a server error is reported, not hidden behind a retry',async()=>{
  const fn=async()=>({ok:false,status:503,json:async()=>({})});
  await assert.rejects(getJSON(fn,'u',undefined,{hedgeMs:1000,limitMs:1000}),/error \(503\)/);
});
test('cancelling stops every request at once',async()=>{
  const f=fake([5000,5000]);const c=new AbortController();setTimeout(()=>c.abort(new Error('Task cancelled.')),30);
  await assert.rejects(getJSON(f.fn,'u',c.signal,{hedgeMs:10,limitMs:5000}),/Task cancelled/);
  assert.ok(f.calls.every(x=>x.signal.aborted));
});
test('a place looked up once is not looked up again',async()=>{
  const {runWeather}=require('../src/core/weather.cjs');let geo=0;
  const fetchFn=async url=>{if(url.includes('geocoding')){geo++;return ok({results:[{name:'Zzyzx',country:'United States',latitude:35.1,longitude:-116.1}]});}
    const hours=Array.from({length:48},(_,i)=>new Date(Date.UTC(2026,11,2,i)).toISOString().slice(0,13)+':00');
    return ok({hourly:{time:hours,temperature_2m:hours.map(()=>10),precipitation_probability:hours.map(()=>5),weather_code:hours.map(()=>1)},daily:{time:['2026-12-02','2026-12-03'],weather_code:[1,1],temperature_2m_max:[12,12],temperature_2m_min:[5,5],precipitation_probability_max:[5,5]},timezone:'UTC',utc_offset_seconds:0});};
  for(let i=0;i<2;i++){try{await runWeather({type:'weather',op:'forecast',day:'today',question:'general',place:'Zzyzx'},{fetch:fetchFn,home:null,saveHome:async()=>{}});}catch{}}
  assert.equal(geo,1);
});
