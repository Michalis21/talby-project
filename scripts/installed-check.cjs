'use strict';
// Installs the real NSIS installer on a clean Windows account and checks what a new user gets:
// files and shortcuts, the built-in native smoke on the installed app, first start, single instance,
// quit timing, and that uninstalling keeps the user's data. Windows only; meant for a CI runner or VM.
// Usage: node scripts/installed-check.cjs <Talby-Setup-*.exe> <empty work folder> <report.json>
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');

const [installer,work,output]=process.argv.slice(2);
if(process.platform!=='win32'||!installer||!work||!output||![installer,work,output].every(p=>path.isAbsolute(p))){
  console.error('Usage on Windows: node scripts/installed-check.cjs <absolute installer> <absolute empty work folder> <absolute report.json>');process.exit(2);
}
if(/\s/.test(work)){console.error('The work folder must not contain spaces (NSIS /D= is unquoted).');process.exit(2);}
fs.mkdirSync(work,{recursive:true});
if(fs.readdirSync(work).length){console.error('The work folder must be empty.');process.exit(2);}

const root=path.resolve(__dirname,'..'),installDir=path.join(work,'installed'),appData=process.env.APPDATA;
const exe=path.join(installDir,'Talby.exe'),uninstaller=path.join(installDir,'Uninstall Talby.exe');
const standardProfile=path.join(appData,'talby-desktop');
const report={scope:'Real NSIS installer on a clean Windows account (CI runner). Silent install to a test folder, installed app, standard profile.',installer:path.basename(installer),checks:[],timings:{},errors:[]};
const record=(name,passed,detail)=>{report.checks.push({name,passed:Boolean(passed),...(detail===undefined?{}:{detail})});console.log(`${passed?'PASS':'FAIL'} ${name}${detail===undefined?'':' · '+JSON.stringify(detail)}`);};
const exited=child=>new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve(child.exitCode);else child.once('exit',code=>resolve(code));});
async function until(fn,ms,step=100){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return true;await wait(step);}return false;}
const running=()=>/Talby\.exe/i.test(spawnSync('tasklist',['/FI','IMAGENAME eq Talby.exe','/NH'],{encoding:'utf8'}).stdout||'');

async function main(){
  // 1. Install silently.
  let started=Date.now();
  const install=spawnSync(installer,['/S','/D='+installDir],{windowsHide:true,timeout:300000});
  report.timings.installMs=Date.now()-started;
  record('Silent install finishes with exit code 0',install.status===0,{status:install.status});
  record('Installed app and uninstaller are in the chosen folder',fs.existsSync(exe)&&fs.existsSync(uninstaller));
  const startMenu=path.join(appData,'Microsoft','Windows','Start Menu','Programs','Talby.lnk');
  const desktop=path.join(os.homedir(),'Desktop','Talby.lnk');
  record('Start menu shortcut is created',fs.existsSync(startMenu));
  record('Desktop shortcut is created',fs.existsSync(desktop)||fs.existsSync(path.join(process.env.PUBLIC||'C:\\Users\\Public','Desktop','Talby.lnk')));
  // PKG-003: Windows shows product, company and version in the file's Properties > Details.
  const info=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$v=(Get-Item -LiteralPath '${exe.replace(/'/g,"''")}').VersionInfo;[pscustomobject]@{product=$v.ProductName;company=$v.CompanyName;description=$v.FileDescription;fileVersion=$v.FileVersion;productVersion=$v.ProductVersion;copyright=$v.LegalCopyright}|ConvertTo-Json -Compress`],{encoding:'utf8',windowsHide:true,timeout:60000});
  let details=null;try{details=JSON.parse(info.stdout);}catch{}
  const pkg=require(path.join(root,'package.json'));
  record('Talby.exe carries its product name, company and version in Windows file properties',details&&details.product==='Talby'&&Boolean(details.company)&&Boolean(details.productVersion)&&details.fileVersion===pkg.build.buildVersion,details||{stderr:(info.stderr||'').slice(-200)});
  record('Installing does not create user data before the first start',!fs.existsSync(path.join(standardProfile,'talby.json')));

  // 1b. The bundled voice runtime starts from the install folder (decoder, speech import, VAD, audio devices).
  const voicePython=path.join(installDir,'resources','audio-runtime','python.exe'),worker=path.join(installDir,'resources','audio','worker.py');
  if(fs.existsSync(voicePython)){
    started=Date.now();
    const check=spawnSync(voicePython,[worker,'--check'],{encoding:'utf8',windowsHide:true,timeout:120000,env:Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PYTHON(HOME|PATH)$/i.test(k)))});
    report.timings.voiceCheckMs=Date.now()-started;
    const line=(check.stdout||'').split(/\r?\n/).map(l=>{try{return JSON.parse(l);}catch{return null;}}).find(m=>m&&m.type==='check');
    record('Bundled voice runtime starts: decoder, speech import and voice detection load',check.status===0&&line&&line.decoder===true&&line.speech_import===true&&line.vad===true,{status:check.status,ms:report.timings.voiceCheckMs,line,stderr:(check.stderr||'').slice(-300)||undefined});
  }else record('Installer bundles the voice runtime',false,{missing:'resources/audio-runtime/python.exe'});

  // 2. The built-in native verification, run by the installed app in an isolated profile.
  const smokeProfile=path.join(work,'smoke-profile');
  spawnSync(process.execPath,[path.join(root,'scripts','build-window-fixture.cjs'),smokeProfile],{env:{...process.env,TALBY_TEST_WORK:work},stdio:'inherit'});
  started=Date.now();
  const smoke=spawn(exe,['--smoke-test'],{env:{...process.env,TALBY_SMOKE_PROFILE:smokeProfile,TALBY_SMOKE_UNATTENDED:'1',TALBY_TEST_WINDOW_FIXTURE:path.join(smokeProfile,'TalbyWindowFixture.exe')},stdio:'inherit'});
  const smokeDone=await Promise.race([exited(smoke),wait(600000).then(()=>'timeout')]);
  if(smokeDone==='timeout')smoke.kill();
  report.timings.smokeMs=Date.now()-started;
  let smokeReport=null;try{smokeReport=JSON.parse(fs.readFileSync(path.join(smokeProfile,'smoke-report.json'),'utf8'));}catch{}
  const failed=smokeReport?.checks?.filter(c=>!c.passed)||[];
  report.smoke=smokeReport&&{version:smokeReport.version,passed:smokeReport.checks.length-failed.length,total:smokeReport.checks.length,failed:failed.map(c=>c.name),errors:smokeReport.errors};
  record('Installed app passes its native verification on a fresh profile',smokeDone===0&&smokeReport&&!failed.length&&!smokeReport.errors.length,report.smoke&&{errors:report.smoke.errors,passed:report.smoke.passed,total:report.smoke.total,...(failed.length?{failed:failed.map(c=>c.name.slice(0,200))}:{})});
  await until(()=>!running(),15000);

  // 3. First normal start on the standard profile, then a second launch.
  // Time to an interactive dashboard: the app prints "Talby dashboard loaded" once the renderer is ready.
  const dashboardTimer=child=>new Promise(resolve=>{const t=Date.now();let text='';const timer=setTimeout(()=>resolve(null),30000);
    child.stdout?.setEncoding('utf8');child.stdout?.on('data',c=>{text+=c;const loaded=/Talby dashboard loaded(?: (\{[^}]*\}))?/.exec(text);if(loaded){clearTimeout(timer);if(loaded[1])report.startupMarks=[...(report.startupMarks||[]),JSON.parse(loaded[1])];resolve(Date.now()-t);}});child.once('exit',()=>{clearTimeout(timer);resolve(null);});});
  started=Date.now();
  const first=spawn(exe,[],{stdio:['ignore','pipe','ignore']});
  const firstDashboard=dashboardTimer(first);
  const created=await until(()=>fs.existsSync(path.join(standardProfile,'talby.json')),30000);
  report.timings.firstStartProfileMs=created?Date.now()-started:null;
  record('First start creates the standard profile',created,{ms:report.timings.firstStartProfileMs});
  record('First start keeps running (no crash in 5 s)',await wait(5000).then(()=>first.exitCode===null&&first.signalCode===null));
  // Finish measuring startup before the handoff launches a competing Electron process.
  report.timings.coldDashboardMs=await firstDashboard;
  started=Date.now();
  const second=spawn(exe,[],{stdio:'ignore'});
  const secondExit=await Promise.race([exited(second),wait(15000).then(()=>'timeout')]);
  record('A second launch hands over to the running copy and exits',secondExit===0&&first.exitCode===null&&first.signalCode===null,{ms:Date.now()-started,exit:secondExit});
  if(secondExit==='timeout')second.kill();
  spawnSync('taskkill',['/IM','Talby.exe','/T','/F'],{stdio:'ignore'});
  await until(()=>!running(),15000);
  const again=spawn(exe,[],{stdio:['ignore','pipe','ignore']});
  report.timings.warmDashboardMs=await dashboardTimer(again);
  record('Dashboard is ready in under 3 s on a cold first start and under 2 s on the next start',report.timings.coldDashboardMs!==null&&report.timings.coldDashboardMs<3000&&report.timings.warmDashboardMs!==null&&report.timings.warmDashboardMs<2000,{coldMs:report.timings.coldDashboardMs,warmMs:report.timings.warmDashboardMs,marks:report.startupMarks});
  spawnSync('taskkill',['/IM','Talby.exe','/T','/F'],{stdio:'ignore'});
  await until(()=>!running(),15000);

  const {_electron}=require('playwright-core');
  // Launches the installed app on its own profile and waits until the dashboard answers.
  const launch=async profile=>{
    const app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile],timeout:40000});
    let page;await until(()=>{page=app.windows().find(w=>w.url().endsWith('/index.html'));return Boolean(page);},20000);
    if(!page)throw new Error('the dashboard window did not open');
    await page.waitForFunction(async()=>Boolean(await window.talby?.snapshot()),{},{timeout:20000});
    return {app,page,child:app.process()};
  };
  const quit=async({app,page,child})=>{const gone=exited(child);void page.evaluate(()=>window.talby.window('quit')).catch(()=>{});
    if(await Promise.race([gone,wait(10000).then(()=>'timeout')])==='timeout')child.kill();await app.close().catch(()=>{});};

  // 4a. Crash recovery: Talby is killed right after answering (as a crash or power cut would),
  // and the next start must bring back the same conversation and the running timer.
  try{
    const crashProfile=path.join(work,'crash-profile');fs.mkdirSync(crashProfile);
    const first=await launch(crashProfile);
    const reply=await first.page.evaluate(()=>window.talby.command('Set a timer for 10 minutes'));
    const before=await first.page.evaluate(()=>window.talby.snapshot());
    const timer=before.timers.at(-1);
    started=Date.now();
    spawnSync('taskkill',['/PID',String(first.child.pid),'/T','/F'],{stdio:'ignore'});
    await exited(first.child);await first.app.close().catch(()=>{});
    await until(()=>!running(),15000);
    const second=await launch(crashProfile);
    report.timings.crashRestartMs=Date.now()-started;
    // What Talby itself holds while idle, per process, so a heavy part shows up in the log (measured, not yet a budget).
    await wait(5000);
    const parts=await second.app.evaluate(({app,BrowserWindow})=>({windows:BrowserWindow.getAllWindows().length,processes:app.getAppMetrics().map(m=>({type:m.name||m.type,mb:Math.round((m.memory.privateBytes||0)/1024),workingMb:Math.round(m.memory.workingSetSize/1024)}))}));
    report.memory=parts;console.log('Idle memory',JSON.stringify(parts));
    console.log('Start marks (ms)',JSON.stringify(await second.app.evaluate(()=>globalThis.talbyStartup||null)));
    const after=await second.page.evaluate(()=>window.talby.snapshot());
    const texts=after.messages.map(m=>m.text);
    // The same conversation must come back with everything said before the kill; a notice added on the next start (for example a recovery note) is allowed after it.
    const sameChat=after.active===before.active&&after.messages.length>=before.messages.length&&before.messages.every((m,i)=>after.messages[i]?.text===m.text);
    const timerBack=after.timers.some(t=>t.id===timer?.id&&t.due===timer?.due);
    record('After a forced kill, the next start restores the last conversation and its running timer',
      Boolean(timer)&&sameChat&&texts.includes('Set a timer for 10 minutes')&&timerBack,
      {reply:String(reply?.message||'').slice(0,80),messages:[before.messages.length,after.messages.length],sameActive:after.active===before.active,extra:after.messages.slice(before.messages.length).map(m=>String(m.text).slice(0,60)),sameChat,timerBack,restartMs:report.timings.crashRestartMs});
    await quit(second);
  }catch(error){report.errors.push('Crash recovery: '+error.message);record('After a forced kill, the next start restores the last conversation and its running timer',false,{error:error.message.slice(0,200)});}
  await until(()=>!running(),15000);

  // 4. Quit through the same path as the tray menu (renderer → requestQuit) on a separate profile.
  try{
    const quitProfile=path.join(work,'quit-profile');fs.mkdirSync(quitProfile);
    const {page,child}=await launch(quitProfile),gone=exited(child);
    // OPS-001/002/003: Check Talby and Send feedback work in the installed app and leak nothing personal.
    const check=await page.evaluate(()=>window.talby.selfCheck({action:'run'})).catch(e=>({error:e.message}));
    record('Check Talby runs in the installed app and explains each result',Array.isArray(check.items)&&check.items.length>=4&&check.items.every(i=>i.title&&i.detail)&&['data','space','ai','microphone'].every(id=>check.items.some(i=>i.id===id)),{summary:check.summary,items:check.items?.map(i=>`${i.status}:${i.id}`),error:check.error});
    const fb=await page.evaluate(()=>window.talby.feedback({kind:'preview',message:'Installed check',includeDetails:true})).catch(e=>({error:e.message}));
    const user=os.userInfo().username,home=os.homedir();
    record('Send feedback builds a report with the check summary, addressed to the support email, without the Windows user name or home folder',
      typeof fb.text==='string'&&fb.text.includes('Check Talby:')&&fb.channels?.email===true&&!fb.text.includes(home)&&!(user.length>=3&&new RegExp(`\\b${user.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`,'i').test(fb.text)),{chars:fb.text?.length,email:fb.channels?.email,error:fb.error});
    started=Date.now();
    void page.evaluate(()=>window.talby.window('quit')).catch(()=>{});
    const code=await Promise.race([gone,wait(10000).then(()=>'timeout')]);
    report.timings.quitMs=code==='timeout'?null:Date.now()-started;
    record('Quit fully exits within 5 seconds',code!=='timeout'&&report.timings.quitMs<=5000,{ms:report.timings.quitMs,exit:code});
    if(code==='timeout')child.kill();
  }catch(error){report.errors.push('Quit check: '+error.message);record('Quit fully exits within 5 seconds',false,{error:error.message.slice(0,200)});}
  await until(()=>!running(),15000);

  // 4b. "Lock my computer." through the installed app. Talby only says "Locked" once Windows
  // reports the lock screen to the app, This runs
  // last on the desktop: nothing after it needs an unlocked screen.
  try{
    const lockProfile=path.join(work,'lock-profile');fs.mkdirSync(lockProfile);
    const session=await launch(lockProfile);
    started=Date.now();
    const reply=await session.page.evaluate(()=>window.talby.command('Lock my computer.'));
    report.timings.lockMs=Date.now()-started;
    const logonUi=await until(()=>/LogonUI\.exe/i.test(spawnSync('tasklist',['/FI','IMAGENAME eq LogonUI.exe','/NH'],{encoding:'utf8'}).stdout||''),5000,200);
    const message=String(reply?.message||'');
    record('“Lock my computer.” locks Windows and Talby confirms it from the lock-screen event',message==='Locked your computer.'&&logonUi,{message,logonUi,ms:report.timings.lockMs});
    await quit(session);
  }catch(error){report.errors.push('Lock: '+error.message);record('“Lock my computer.” locks Windows and Talby confirms it from the lock-screen event',false,{error:error.message.slice(0,200)});}
  await until(()=>!running(),15000);

  // 5. Uninstall silently; the user's data must stay.
  started=Date.now();
  spawnSync(uninstaller,['/S'],{windowsHide:true,timeout:120000});
  const removed=await until(()=>!fs.existsSync(exe),60000,250);
  report.timings.uninstallMs=Date.now()-started;
  record('Silent uninstall removes the app',removed);
  record('Uninstall keeps conversations, memory and settings',fs.existsSync(path.join(standardProfile,'talby.json')));
  // The uninstaller copies itself to TEMP and keeps working after Talby.exe is gone; give it time to finish.
  const shortcutsGone=await until(()=>!fs.existsSync(startMenu)&&!fs.existsSync(desktop),30000,250);
  report.timings.uninstallFinishedMs=Date.now()-started;
  record('Uninstall removes the Start menu and desktop shortcuts',shortcutsGone,{startMenu:fs.existsSync(startMenu),desktop:fs.existsSync(desktop)});
}

main().catch(error=>{report.errors.push(error.message);console.error(error);}).finally(()=>{
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  const failed=report.checks.filter(c=>!c.passed);
  const lines=[`## Installed app on a clean Windows account: ${failed.length||report.errors.length?'FAIL':'PASS'}`,'',`${report.checks.length-failed.length}/${report.checks.length} checks passed · timings ${JSON.stringify(report.timings)}`,'',...report.checks.map(c=>`- ${c.passed?'✅':'❌'} ${c.name}${c.detail?` · \`${JSON.stringify(c.detail)}\``:''}`)];
  if(report.smoke?.failed?.length)lines.push('','Native smoke failures:',...report.smoke.failed.map(n=>'- '+n));
  if(report.errors.length)lines.push('','Errors:',...report.errors.map(e=>'- '+e));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
  console.log(lines.join('\n'));
  process.exit(failed.length||report.errors.length?1:0);
});
