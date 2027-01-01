'use strict';
// Explicit opt-in. Test the production Groq client against invented screens only.
// Windows controls limited to the child process. No personal content or credentials in logs.
const {app,safeStorage}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const {TASKS,desk}=require(process.cwd()+'/scripts/free-ai-bench.cjs');
const {runCloudAction}=require(process.cwd()+'/src/core/cloud-actions.cjs');
const {createAccounts}=require(process.cwd()+'/src/core/own-accounts.cjs');
const {FreeCloud}=require(process.cwd()+'/src/core/free-cloud.cjs');
const {secureFile}=require(process.cwd()+'/src/core/secure-file.cjs');
if(!process.argv.includes('--synthetic-groq'))throw Error('Requires --synthetic-groq and a connected free account');
// Electron secure storage is profile-bound. Use Talby's normal profile only.
const profile=require(process.cwd()+'/src/core/profile-location.cjs'),base=app.getPath('appData');
const dir=profile.readPointer(base).path||profile.standardDir(base);
if(!fs.existsSync(path.join(dir,'own-ai.enc')))throw Error('Connect Groq in Talby first');
app.setPath('userData',dir);
if(!app.requestSingleInstanceLock()){console.log('Close Talby before checking.');app.exit(2);}
async function check(){
  const file=secureFile({file:path.join(dir,'own-ai.enc'),safeStorage});
  const limit=process.argv.includes('--extended')?48:16;
  let calls=0,next=0;
  const accounts=createAccounts({serial:true,store:{read:()=>file.read(),write:async()=>{}},
    fetcher:async(url,options)=>{
      if(url!=='https://api.groq.com/openai/v1/chat/completions'||calls>=limit)throw Error('Request limit');
      await require('node:timers/promises').setTimeout(Math.max(0,next-Date.now()),null,{signal:options.signal});
      next=Date.now()+3000;
      calls++;
      const r=await fetch(url,options);
      console.log('Groq HTTP',r.status);
      return r;
    }});
  await accounts.load();
  const usage=path.join(dir,'free-ai-usage.json');
  const cloud=new FreeCloud({accounts,
    loadUsage:async()=>fs.existsSync(usage)?JSON.parse(fs.readFileSync(usage,'utf8')):null,
    saveUsage:async value=>{
      fs.writeFileSync(usage+'.tmp',JSON.stringify(value),{mode:0o600});
      fs.renameSync(usage+'.tmp',usage);
    }});
  await cloud.initialize();
  if(!cloud.usable()){console.log('Account:',cloud.state());return 2;}

  const {spawn}=require('node:child_process');
  const root=process.cwd();
  const b=new(require(root+'/src/core/desktop-bridge.cjs').DesktopBridge)({resources:root+'/desktop',scope:()=>'sample',serve:true});
  await b.enable();
  const target=spawn(process.execPath,['scripts/paired-visible.cjs','--external'],{cwd:root,windowsHide:false});
  const result=new Promise(resolve=>target.on('exit',resolve));
  let driverState='incomplete';
  let output='';
  target.stdout.on('data',d=>output+=d);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const goal=fs.readFileSync('scripts/paired-desktop.cjs','utf8').match(/^const goal='([^']+)';$/m)[1];
  const labels=new Set(['Start review','Green report','Blue report','Retry','Cancel','Verify']);
  const status=['Review queue','Choose a report','Temporary error. Retry to load the report.','Blue report ready','Review complete'];
  const checkWindow=w=>{if(w?.pid!==target.pid||!['Review queue','Review desk'].includes(w.title))throw Error('Focus');};
  const words=async w=>{checkWindow(w);const c=await b.contextFront(w.handle);checkWindow(c.window);return c.texts.filter(t=>status.includes(t)).join(' ');};
  const look=async()=>{
    const f=await b.listFront();checkWindow(f.window);
    return {window:f.window,items:f.items.filter(i=>i.kind==='Button'&&labels.has(i.name))};
  };
  try{
    let first;
    // The operator may focus the queue, but must never choose a test action.
    for(let i=0;i<60&&!first;i++){
      await wait(400);
      try{first=await look()}catch{}
    }
    if(!first)throw Error('Focus');
    console.log('native controls',first.items.length);
    const r=await runCloudAction({goal,look,words,capable:true,settle:250,
      ask:(m,s)=>cloud.act(m,s,AbortSignal.timeout(25000)),
      click:async(i,h)=>{const f=await look();if(f.window.handle!==h||!f.items.some(x=>x.ref===i.ref&&x.name===i.name))throw Error('stale');await b.clickRef(i.ref,h);}});
    driverState=r.state;console.log('state',r.state);
  }catch(e){driverState=e.message==='Focus'?'focus':e.code||e.name;console.log('driver stopped',driverState)}
  finally{await b.dispose()}
  await Promise.race([result,wait(2500)]);
  if(target.exitCode===null)target.kill();
  const line=output.split(/\r?\n/).find(s=>s.startsWith('{"driver":'));
  const evidence=line?JSON.parse(line):null;
  console.log('result',line||'incomplete',calls);
  const source=require('node:crypto').createHash('sha256').update(fs.readFileSync('scripts/paired-desktop.cjs')).digest('hex');
  fs.mkdirSync('../paired-results',{recursive:true});
  fs.writeFileSync('../paired-results/native-'+Date.now()+'.json',JSON.stringify({source,mode:'Metis Windows accessibility',evidence,calls,driverState},null,2));
  return evidence?.passed?0:1;
}
app.whenReady().then(check).then(code=>app.exit(code)).catch(()=>{console.error('Live check stopped without completing.');app.exit(2);});
