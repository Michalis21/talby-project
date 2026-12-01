'use strict';
// Offline latency harness. It measures only what can be measured without a Windows PC, and says so:
//  1. decision: text -> routing decision (production router, no model), cold and warm, with the slowest inputs
//  2. startup: time to load the main-process modules
//  3. save: writing the saved profile with a realistic history
//  4. open-app: how many helper processes and signature checks one "open app" request costs, and the wall
//     time that adds up to under stated per-process costs (SIMULATED costs; measure the real ones on the PC)
// Usage: node scripts/measure-latency.cjs [--json out.json]
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {makeTempDir,removeTempDir}=require('./safe-temp.cjs');
const root=path.resolve(__dirname,'..');
const pct=(values,p)=>{const s=[...values].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
const ms=v=>Math.round(v*100)/100;
const out={node:process.version,platform:process.platform};

// 2. startup (first, so module cache is cold)
{
  const mods=['intent','command-request','request-routing','plans','action-registry','intelligence-modes','local-ai','ollama','gateway','personal-memory','free-cloud','windows-apps','chrome-workspace','system-controls','desktop-commands'];
  const rows=[];let total=0;
  for(const name of mods){const file=path.join(root,'src/core',name+'.cjs');if(!fs.existsSync(file))continue;const t=performance.now();try{require(file);}catch{}const d=performance.now()-t;rows.push([name,ms(d)]);total+=d;}
  out.startup={totalMs:ms(total),slowest:rows.sort((a,b)=>b[1]-a[1]).slice(0,5)};
}

// 1. decision
{
  const {interpretRequest,answerRoute}=require(path.join(root,'src/core/request-routing.cjs'));
  const corpus=[...require(path.join(root,'tests/fixtures/routing-benchmark.json')).map(i=>i.text),...require(path.join(root,'tests/fixtures/everyday-routes.json')).map(i=>i.text)];
  const account={configured:true,signedIn:true,usage:{plan:'p'},plans:{p:{cloudAvailable:true}}};
  const run=text=>{const t=performance.now();const intent=interpretRequest(text,{readClipboard:()=>''});if(intent.type==='ai')answerRoute(intent.text,account,{mode:'auto',localReady:true,localWarm:true});return performance.now()-t;};
  const cold=corpus.map(t=>[t,run(t)]);
  const warm=[];for(let r=0;r<20;r++)for(const t of corpus)warm.push([t,run(t)]);
  const times=warm.map(w=>w[1]);
  out.decision={inputs:corpus.length,coldFirstMs:ms(cold[0][1]),coldP95Ms:ms(pct(cold.map(c=>c[1]),.95)),coldMaxMs:ms(Math.max(...cold.map(c=>c[1]))),
    warmP50Ms:ms(pct(times,.5)),warmP95Ms:ms(pct(times,.95)),warmMaxMs:ms(Math.max(...times)),
    slowestCold:cold.sort((a,b)=>b[1]-a[1]).slice(0,5).map(([t,d])=>[t.slice(0,48),ms(d)])};
}

// 3. save
{
  const {atomicWrite}=require(path.join(root,'src/core/atomic-store.cjs'));
  const chats=[];for(let c=0;c<100;c++){const messages=[];for(let m=0;m<40;m++)messages.push({id:'m'+m,role:m%2?'assistant':'user',text:'x'.repeat(400),kind:'ai',ts:1,route:'local'});chats.push({id:'c'+c,title:'Chat '+c,created:1,messages});}
  const db={settings:{},chats,active:'c0',timers:[],files:[],tasks:[],reminders:[],snippets:[]};
  const dir=makeTempDir('latency'),file=path.join(dir,'data.json');
  const t=[];for(let i=0;i<15;i++){const s=performance.now();atomicWrite(file,JSON.stringify(db,null,2));t.push(performance.now()-s);}
  out.save={profileKB:Math.round(fs.statSync(file).size/1024),p50Ms:ms(pct(t,.5)),p95Ms:ms(pct(t,.95))};
  const c=[];for(let i=0;i<15;i++){const s=performance.now();atomicWrite(file,JSON.stringify(db));c.push(performance.now()-s);}
  out.saveCompact={p50Ms:ms(pct(c,.5))};
  removeTempDir(dir);
}

// 4. open-app (simulated per-process costs)
async function openApp(){
  const {WindowsApps}=require(path.join(root,'src/core/windows-apps.cjs'));
  const {EventEmitter}=require('node:events');
  let verified;try{verified=require(path.join(root,'src/core/verification-cache.cjs')).shared;}catch{verified={check:async(k,f,v)=>v()};}
  const COST={helper:150,powershell:900,launch:50,poll:150};   // ASSUMED, not measured
  const state={helper:0,powershell:0,simulated:0};
  let visible=false;
  const apps=new WindowsApps({platform:'win32',resources:'fixture',roaming:process.cwd(),systemRoot:process.cwd(),
    isFile:async()=>true,verifySpotify:async()=>{state.powershell++;state.simulated+=COST.powershell;return true;},
    // The real checks go through the shared verification cache; a real file stands in for the app binary.
    verifyChrome:async()=>{await verified.check('chrome-signature',process.execPath,async()=>{state.powershell++;state.simulated+=COST.powershell;return true;});return process.execPath;},
    verifyRegistered:async()=>verified.check('signed:Microsoft Corporation:winword.exe',process.execPath,async()=>{state.powershell++;state.simulated+=COST.powershell;return true;}),
    inspectFile:async file=>({path:file,identity:'1:2:3:4:5'}),
    spawnProcess(){const child=new EventEmitter();child.unref=()=>{};state.simulated+=COST.launch;visible=true;queueMicrotask(()=>child.emit('spawn'));return child;},
    waitFor:async()=>{state.simulated+=COST.poll;},now:()=>state.simulated});
  apps.packet=async request=>{state.helper++;state.simulated+=COST.helper;
    if(request.action==='locate-app')return {paths:['C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE']};
    return request.action==='launch-package'?{dispatched:true}:{visible,registered:false};};
  const results={};
  for(const target of ['word','word','chrome','chrome']){
    state.helper=0;state.powershell=0;state.simulated=0;visible=false;
    const t=performance.now();
    const prepared=await apps.prepare(target);await apps.open(prepared);
    (results[target]??=[]).push({helperProcesses:state.helper,signatureChecks:state.powershell,simulatedMs:state.simulated});
  }
  return {assumedCostsMs:COST,runs:results};
}
const finish=async()=>{
  try{out.openApp=await openApp();}catch(error){out.openApp={error:error.message};}
  const json=process.argv.indexOf('--json');
  const text=JSON.stringify(out,null,2);
  console.log(text);
  if(json>0)fs.writeFileSync(process.argv[json+1],text);
};
finish();
