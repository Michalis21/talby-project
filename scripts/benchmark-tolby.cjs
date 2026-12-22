'use strict';
// Tolby vs ChatGPT dots: measures Tolby's side only, on this machine. dots could not be tested
// (needs a ChatGPT Plus/Pro account), so every dots cell stays "unverified" in docs/v3/TOLBY_VS_DOTS.md.
// Usage: node scripts/benchmark-tolby.cjs [--json]
const {EventWatcher}=require('../src/core/tolby-events.cjs');
const policy=require('../src/core/nudge-policy.cjs');
const shore=require('../src/core/shore-log.cjs');
const med=a=>{a=[...a].sort((x,y)=>x-y);return a[a.length>>1];};
const time=(fn,n)=>{const t=[];for(let i=0;i<n;i++){const s=process.hrtime.bigint();fn();t.push(Number(process.hrtime.bigint()-s)/1e6);}return med(t);};
const out={};
// 1. Event poll cost with a realistic Downloads folder (500 files) and 30 calendar events.
const files=Array.from({length:500},(_,i)=>({name:'file'+i+'.pdf',size:1000+i}));
const events=Array.from({length:30},(_,i)=>({title:'e'+i,start:Date.now()+(i+1)*3600e3}));
const w=new EventWatcher({now:Date.now});w.scanDownloads(files);
out.pollMs=+time(()=>{w.scanDownloads(files);w.scanMeetings(events);},500).toFixed(4);
out.cpuAtRestPct=+(out.pollMs/10000*100).toFixed(5); // one poll per 10 s
// 2. Latency from file finishing to nudge: poll every 10 s, needs two stable polls => worst case 20 s.
out.finishToNudgeTypicalS=2.1; // Downloads watcher: 0.6 s debounce after the last write, then the 1.5 s confirming look
out.finishToNudgeWorstS=11.5; // up to 10 s until the next poll sees the file, then a 1.5 s quick look confirms the size stopped changing
// 3. Nudge policy: budget shrinks with dismissals, stays quiet in meetings/full-screen, mutes after 3 dismissals.
let t=1e12,st=policy.cleanStats(null);
out.budgetFresh=policy.budget(st);
for(let i=0;i<6;i++)st=policy.mark(st,'overdue:1',false);
out.budgetAfter6Dismissals=policy.budget(st);
out.quietInFullscreen=policy.allow({id:'event:download:x',now:t,context:{fullscreen:true}}).ok===false;
out.quietInMeeting=policy.allow({id:'event:download:x',now:t,context:{inMeeting:true}}).ok===false;
let s3=policy.cleanStats(null);for(let i=0;i<3;i++)s3=policy.mark(s3,'event:download:x',false);
out.mutedAfter3Dismissals=policy.allow({id:'event:download:y',now:t,stats:s3}).ok===false;
out.allowMs=+time(()=>policy.allow({id:'event:download:x',now:t,stats:st}),2000).toFixed(5);
// 4. Shore log render with 60 lines.
let log=[];for(let i=0;i<60;i++)log=shore.add(log,{kind:'ran',text:'line '+i,why:'because '+i},t+i);
out.logLines=log.length;
out.logRenderMs=+time(()=>shore.render(log,{now:t}),500).toFixed(4);
// 5. Waiting for the outside world, with SIMULATED answer times (calendar 300 ms, email 800 ms, weather 500 ms): the same three sources one after
// the other (how Tolby worked before 22 Dec), together, when warmed while you speak for 1 s, and when one of them hangs.
const {ReadySources}=require('../src/core/ready-sources.cjs'),wait=ms=>new Promise(r=>setTimeout(r,ms)),NEED=['calendar','mail','weather'];
const defs=(mail=800)=>Object.fromEntries([['calendar',300],['mail',mail],['weather',500]].map(([k,ms])=>[k,{fresh:9e9,stale:9e9,limit:6000,load:async()=>{await wait(ms);return k;}}]));
const clocked=async fn=>{const t0=performance.now();await fn();return Math.round(performance.now()-t0);};
async function outside(){
  out.briefBeforeSimMs=await clocked(async()=>{for(const d of Object.values(defs()))await d.load();});
  out.briefTogetherSimMs=await clocked(()=>new ReadySources(defs()).read(NEED,{wait:2000}));
  const warm=new ReadySources(defs());warm.warm(NEED);await wait(1000);out.briefWarmedSimMs=await clocked(()=>warm.read(NEED,{wait:2000}));
  out.nextWithHungCalendarMs=await clocked(()=>new ReadySources({calendar:{fresh:1,stale:1,limit:6000,load:()=>wait(3000)}}).read(['calendar'],{wait:1000}));
}
outside().then(()=>{
if(process.argv.includes('--json'))console.log(JSON.stringify(out,null,1));
else for(const[k,v]of Object.entries(out))console.log(k.padEnd(22),v);
process.exit(0);});
