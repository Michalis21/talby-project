'use strict';
// Explicit opt-in. Test the production Groq client against invented screens only.
// No real desktop adapters, model responses or credentials in logs.
const {app,safeStorage}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const {TASKS,desk}=require('./free-ai-bench.cjs');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const {createAccounts}=require('../src/core/own-accounts.cjs');
const {FreeCloud}=require('../src/core/free-cloud.cjs');
const {secureFile}=require('../src/core/secure-file.cjs');
if(!process.argv.includes('--synthetic-groq'))throw Error('Requires --synthetic-groq and a connected free account');
// Electron secure storage is profile-bound. Use Talby's normal profile only.
const profile=require('../src/core/profile-location.cjs'),base=app.getPath('appData');
const dir=profile.readPointer(base).path||profile.standardDir(base);
if(!fs.existsSync(path.join(dir,'own-ai.enc')))throw Error('Connect Groq in Talby first');
app.setPath('userData',dir);
if(!app.requestSingleInstanceLock()){console.log('Close Talby before checking.');app.exit(2);}
async function check(){
  const file=secureFile({file:path.join(dir,'own-ai.enc'),safeStorage});
  let calls=0;
  const accounts=createAccounts({hedgeMs:25000,store:{read:()=>file.read(),write:async()=>{}},
    fetcher:async(url,options)=>{
      if(url!=='https://api.groq.com/openai/v1/chat/completions'||calls>=16)throw Error('Request limit');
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
  let failed=0;
  for(const id of ['sk-book-table','sk-mail-draft','word-wrap','sort-size','new-folder','sk-media-play']){
    if(calls>=16||!cloud.usable()){console.log('Stopped at request or account limit');return 2;}
    const task=[...TASKS,...require('./skydive-tasks.cjs')].find(t=>t.id===id);
    const {s,deps}=desk(task);
    const start=Date.now();
    const result=await runCloudAction({goal:task.goal,...deps,capable:true,local:false,
      ask:(messages,schema)=>cloud.act(messages,schema,AbortSignal.timeout(25000))});
    const pass=task.pass(s,result);
    const confirmed=pass&&['done','approval'].includes(result.state);
    console.log(id,confirmed?'PASS':pass?'UNVERIFIED':'FAIL',result.state,Date.now()-start,'ms');
    if(!confirmed)failed++;
  }
  return failed?1:0;
}
app.whenReady().then(check).then(code=>app.exit(code)).catch(()=>{console.error('Live check stopped without completing.');app.exit(2);});
