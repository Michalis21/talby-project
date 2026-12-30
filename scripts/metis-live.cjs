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
  if(process.argv.includes('--paired'))return require('./paired-desktop.cjs').trial(
    (messages,schema)=>cloud.act(messages,schema,AbortSignal.timeout(25000)));
  if(process.argv.includes('--interactive')){
    app.on('window-all-closed',()=>{});
    return require('./metis-interactive.cjs').checkInteractive(
      (messages,schema)=>cloud.act(messages,schema,AbortSignal.timeout(25000)));
  }
  let failed=0;
  const tasks=process.argv.includes('--stress')?
    ['sk-sheet-bold','sk-img-export','sk-win-default','sk-win-wifi','sk-sheet-filter']:
    process.argv.includes('--draft-only')?Array(3).fill('draft-editor'):
    ['draft-editor','word-wrap','sort-size','sk-cal-cancel','new-folder','sk-media-play','sk-sheet-filter','sk-code-commit','sk-book-table','sk-mail-draft'];
  for(const id of tasks){
    if(calls>=limit||!cloud.usable()){console.log('Stopped at request or account limit');return 2;}
    const task=[require('./draft-editor.cjs'),...TASKS,...require('./skydive-tasks.cjs')].find(t=>t.id===id);
    const {s,deps}=task.editor?task.editor():desk(task);
    if(task.editor){
      const intent=require('../src/core/request-routing.cjs').interpretRequest(task.goal);
      if(!require('../src/core/cloud-actions.cjs').cloudGoal(task.goal,intent,{smart:true,writing:true})){
        console.log(id,'FAIL routing');failed++;continue;
      }
    }
    const start=Date.now(),before=calls;
    const result=await runCloudAction({goal:task.goal,...deps,capable:true,local:false,
      ask:(messages,schema)=>cloud.act(messages,schema,AbortSignal.timeout(25000))});
    const pass=task.pass(s,result);
    const confirmed=pass&&['done','approval'].includes(result.state);
    console.log(id,confirmed?'PASS':pass?'UNVERIFIED':'FAIL',result.state,Date.now()-start,'ms',calls-before,'Groq requests',s.at,s.did.map(step=>step.split(' ')[0]).join(','));
    if(!confirmed)failed++;
  }
  return failed?1:0;
}
app.whenReady().then(check).then(code=>app.exit(code)).catch(()=>{console.error('Live check stopped without completing.');app.exit(2);});
