'use strict';
// Real Windows timings for the costs scripts/measure-latency.cjs can only assume: Talby's helper
// round trips, a cold PowerShell versus Talby's warm spare, and opening real apps end to end through
// the production WindowsApps code (prepare + open + visible-window check). Windows only; it opens and
// then closes Notepad, Chrome and Edge, so run it on a CI runner or a test machine, not mid-work.
// Usage: node scripts/measure-windows-latency.cjs [--json out.json]
require('./link-guard.cjs').assertPackageClean();
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync,execFile}=require('node:child_process');
const {performance}=require('node:perf_hooks'),{promisify}=require('node:util');
if(process.platform!=='win32'){console.error('Run this on Windows.');process.exit(2);}
const root=path.resolve(__dirname,'..'),ms=v=>Math.round(v);
const pct=(values,p)=>{const s=[...values].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
const out={node:process.version,os:require('node:os').release(),checks:[]};
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');

function roundTrip(binary,request){
  return new Promise((resolve,reject)=>{
    const t=performance.now(),child=spawn(binary,[],{stdio:['pipe','pipe','ignore'],windowsHide:true});let text='';
    child.stdout.setEncoding('utf8');child.stdout.on('data',c=>text+=c);child.once('error',reject);
    child.once('close',()=>{try{const reply=JSON.parse(text);resolve({ms:performance.now()-t,ok:reply.ok===true});}catch(e){reject(e);}});
    child.stdin.end(JSON.stringify(request));
  });
}
async function series(label,fn,n){
  const runs=[];for(let i=0;i<n;i++)runs.push(await fn());
  const times=runs.map(r=>r.ms);
  return {label,firstMs:ms(times[0]),warmP50Ms:ms(pct(times.slice(1),.5)),maxMs:ms(Math.max(...times)),ok:runs.every(r=>r.ok!==false)};
}

async function main(){
  // 1. Helper round trips (spawn + one request + exit), as Talby pays them per action.
  for(const [name,file] of [['desktop helper','TalbyDesktopHost.exe'],['system helper','TalbySystemHost.exe']]){
    const binary=path.join(root,'desktop','native-host',file);
    if(fs.existsSync(binary))out[name]=await series(name,()=>roundTrip(binary,{action:'version'}),8);
  }
  // 1b. The same request on a helper kept running (--serve), as Talby pays it after the first action.
  for(const [name,file,manifestFile] of [['system helper served','TalbySystemHost.exe','system-host-manifest.json'],['desktop helper served','TalbyDesktopHost.exe','desktop-host-manifest.json']]){
    const binary=path.join(root,'desktop','native-host',file);const manifest=JSON.parse(fs.readFileSync(path.join(root,'src',manifestFile),'utf8'));
    if(fs.existsSync(binary)&&manifest.serve===true){const {HelperServer}=require(path.join(root,'src/core/helper-server.cjs'));const server=new HelperServer({binary,spawnProcess:spawn});
      try{out[name]=await series(name,async()=>{const t=performance.now();const reply=await server.request({action:'version'},{timeout:20000});return {ms:performance.now()-t,ok:reply?.ok===true};},8);}finally{server.stop();}
      // Started while the person is still speaking (Talby does this on capture start): the first request no longer pays start-up.
      const early=new HelperServer({binary,spawnProcess:spawn});
      try{early.prestart();await new Promise(r=>setTimeout(r,800));const t=performance.now();const reply=await early.request({action:'version'},{timeout:20000});out[name+' prestarted']={label:name+' prestarted',firstMs:Math.round(performance.now()-t),ok:reply?.ok===true};}finally{early.stop();}}}
  // 2. PowerShell: a cold start per request versus Talby's warm spare.
  const run=promisify(execFile),script=Buffer.from('exit 0','utf16le').toString('base64'),args=['-NoProfile','-NonInteractive','-EncodedCommand',script];
  out.powershellCold=await series('cold PowerShell',async()=>{const t=performance.now();await run(powershell,args,{windowsHide:true});return {ms:performance.now()-t};},4);
  const {WarmPowerShell}=require(path.join(root,'src/core/warm-powershell.cjs'));
  const warm=new WarmPowerShell({binary:powershell});warm.warm();await new Promise(r=>setTimeout(r,2500));
  out.powershellWarm=await series('warm PowerShell',async()=>{const t=performance.now();await warm.run(powershell,args,{windowsHide:true});const d=performance.now()-t;await new Promise(r=>setTimeout(r,1500));return {ms:d};},4);
  warm.close();
  // 3. Open real apps through the production code, first (cold) and again after closing (warm caches).
  const {WindowsApps}=require(path.join(root,'src/core/windows-apps.cjs'));
  const apps=new WindowsApps({resources:path.join(root,'desktop')});
  out.openApp={};
  for(const [target,image] of [['notepad','notepad.exe'],['chrome','chrome.exe'],['edge','msedge.exe']]){
    const runs=[];
    for(let i=0;i<2;i++){
      // A cold hosted runner sometimes never shows Chrome's first window; one retry from a clean start separates that from a real regression (the retry is recorded).
      let t,ok=true,error,retried=false,done=false;
      for(let attempt=0;attempt<2&&!done;attempt++){
      spawnSync('taskkill',['/IM',image,'/T','/F'],{stdio:'ignore'});await new Promise(r=>setTimeout(r,800));
      t=performance.now();ok=true;
      try{const prepared=await apps.prepare(target);const prepMs=performance.now()-t;const result=await apps.open(prepared);runs.push({ms:ms(performance.now()-t),prepareMs:ms(prepMs),verified:result?.verified!==false,...(attempt?{retried:true}:{})});done=true;}
      catch(e){if(attempt===0){retried=true;continue;}
        ok=false;error=e.message;const failedAt=performance.now()-t;
        // Did a window appear later? Poll the production observer for up to 30 s more.
        let appearedMs=null;const end=performance.now()+30000;
        while(performance.now()<end){try{if((await apps.observe(target)).visible){appearedMs=ms(performance.now()-t);break;}}catch{}await new Promise(r=>setTimeout(r,250));}
        runs.push({ms:ms(failedAt),error,windowAppearedAfterMs:appearedMs,retried:true});
      }
      }
      if(!ok)break;
    }
    spawnSync('taskkill',['/IM',image,'/T','/F'],{stdio:'ignore'});
    out.openApp[target]=runs;
  }
}

main().catch(error=>{out.error=error.message;}).finally(()=>{
  const json=process.argv.indexOf('--json');if(json>0)fs.writeFileSync(process.argv[json+1],JSON.stringify(out,null,2));
  const row=s=>s?`first ${s.firstMs} ms · then p50 ${s.warmP50Ms} ms · max ${s.maxMs} ms${s.ok?'':' · FAILED'}`:'not measured';
  const lines=['## Real Windows timings','',
    `- Desktop helper round trip: ${row(out['desktop helper'])}`,`- System helper round trip: ${row(out['system helper'])}`,
    `- System helper kept running (--serve): ${row(out['system helper served'])}`,`- Desktop helper kept running (--serve): ${row(out['desktop helper served'])}`,`- First request when the helper was started during speech: system ${out['system helper served prestarted']?.firstMs??'n/a'} ms, desktop ${out['desktop helper served prestarted']?.firstMs??'n/a'} ms`,
    `- PowerShell per request: cold ${row(out.powershellCold)}; warm spare ${row(out.powershellWarm)}`,
    ...Object.entries(out.openApp||{}).map(([t,r])=>`- Open ${t} (prepare + open + window check): ${r.map(x=>x.error?`error after ${x.ms} ms (window appeared ${x.windowAppearedAfterMs===null?'never within 30 s':'at '+x.windowAppearedAfterMs+' ms'}): `+x.error:`${x.ms} ms (prepare ${x.prepareMs} ms)`).join(' → ')}`)];
  if(out.error)lines.push('','Error: '+out.error);
  const text=lines.join('\n');console.log(text);console.log(JSON.stringify(out));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
  const failed=out.error||Object.values(out.openApp||{}).some(r=>r.some(x=>x.error));
  process.exit(failed?1:0);
});
