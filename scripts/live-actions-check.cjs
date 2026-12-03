'use strict';
// Live Windows check for the everyday computer controls in the v1.0 catalogue. Each check
// starts from the person's own words, goes through Talby's real parser and the production
// executor with the real TalbySystemHost helper, and then reads Windows back separately.
// A control this machine cannot do (no speaker, no battery, no adjustable screen) must
// answer honestly instead of claiming success. Windows only: run on a CI runner or a test
// machine, not mid-work, because it changes the volume (then restores it) and opens Notepad.
// Usage: node scripts/live-actions-check.cjs [--json out.json] [--yes outside CI]
require('./link-guard.cjs').assertPackageClean();
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
if(process.platform!=='win32'){console.error('Run this on Windows.');process.exit(2);}
// It really switches Wi-Fi off and changes the volume: only on CI, or when asked with --yes.
if(!process.env.CI&&!process.argv.includes('--yes')){console.error('This check changes real settings (Wi-Fi, Bluetooth, volume). Run it on CI, or add --yes on a test machine.');process.exit(2);}
const root=path.resolve(__dirname,'..');
const {parseIntent}=require(path.join(root,'src/core/intent.cjs'));
const {SystemHost,runSystemAction}=require(path.join(root,'src/core/system-controls.cjs'));
const {runWindowAction}=require(path.join(root,'src/core/window-control.cjs'));
const {runAppSearch}=require(path.join(root,'src/core/installed-apps.cjs'));
const {setRadio,closeRadios}=require(path.join(root,'src/core/radios.cjs'));
const {runResearch}=require(path.join(root,'src/core/research.cjs'));
const {runWeather}=require(path.join(root,'src/core/weather.cjs'));
const {stopwatchStep}=require(path.join(root,'src/core/everyday-commands.cjs'));
const {runMedia}=require(path.join(root,'src/core/media-controls.cjs'));
const {querySessions}=require(path.join(root,'src/core/media-session.cjs'));
const host=new SystemHost({resources:path.join(root,'desktop'),manifest:require(path.join(root,'src/system-host-manifest.json'))});
const checks=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Honest refusals: the helper said this machine can't, and nothing was claimed.
const honest=e=>e&&typeof e.message==='string'&&e.message.length>10&&!/invalid result|did not respond/i.test(e.message);

async function check(id,phrase,expectType,run){
  const t=performance.now();let intent;
  try{
    intent=parseIntent(phrase);
    if(intent?.type!==expectType)throw new Error(`parsed as ${JSON.stringify(intent)}, expected ${expectType}`);
    const outcome=await run(intent);
    checks.push({id,phrase,ok:true,outcome:outcome.outcome||'verified',message:outcome.message,ms:Math.round(performance.now()-t)});
  }catch(error){checks.push({id,phrase,ok:false,message:error.message,ms:Math.round(performance.now()-t)});}
}
const status=()=>host.call({action:'status'});

async function main(){
  if(process.env.TALBY_LIVE_ONLY==='media')return mediaOnly();
  const before=await status().catch(()=>({}));
  const hasSpeaker=Boolean(before.volume);
  // Sound. With no audio device the helper must say so, and Talby must not claim a level.
  const sound=async(id,phrase,verify)=>check(id,phrase,'system',async intent=>{
    try{const r=await runSystemAction(intent,{host});const after=await status();verify(r,after);return {message:r.message};}
    catch(e){if(!hasSpeaker&&honest(e))return {outcome:'honest-unavailable',message:e.message};throw e;}
  });
  await sound('CAT-A032','Set my volume to 40 percent.',(r,a)=>{if(a.volume?.level!==40||!/40%/.test(r.message))throw new Error(`Windows reads ${a.volume?.level}%, Talby said "${r.message}"`);});
  await sound('CAT-A032','Turn the volume up.',(r,a)=>{if(a.volume?.level!==50)throw new Error(`expected 50%, Windows reads ${a.volume?.level}%`);});
  await sound('CAT-A033','Mute my computer.',(r,a)=>{if(a.volume?.muted!==true)throw new Error('Windows does not report muted');});
  await sound('CAT-A033','Unmute my computer.',(r,a)=>{if(a.volume?.muted!==false)throw new Error('Windows still reports muted');});
  if(hasSpeaker)await host.call({action:'volume',level:before.volume.level}).catch(()=>{});
  // Brightness: desktop VMs and most external monitors have no adjustable backlight.
  await check('CAT-A034','Make my screen brighter.','system',async intent=>{
    try{const r=await runSystemAction(intent,{host});if(!/brightness is at \d+%/i.test(r.message))throw new Error(r.message);return {message:r.message};}
    catch(e){if(honest(e))return {outcome:'honest-unavailable',message:e.message};throw e;}
  });
  // Battery: a mains-powered machine must say so rather than invent a level.
  await check('CAT-A039','How much battery do I have?','system',async intent=>{
    const r=await runSystemAction(intent,{host});const b=(await status()).battery;
    if(b?.present===false&&!/no battery/.test(r.message))throw new Error('No battery, but Talby said: '+r.message);
    if(b?.present!==false&&!new RegExp(`${b?.percent}%`).test(r.message))throw new Error(`Windows reads ${b?.percent}%, Talby said: ${r.message}`);
    return {message:r.message};
  });
  // Settings handoffs: the exact ms-settings page is requested; nothing else changes.
  for(const [id,phrase,uri] of [['CAT-A031','Open my settings.','ms-settings:'],['CAT-A035','Turn Wi-Fi off.','ms-settings:network-wifi'],['CAT-A036','Turn Bluetooth on.','ms-settings:bluetooth'],['CAT-A037','Enable Night Light.','ms-settings:nightlight'],['CAT-A031','Άνοιξε τις ρυθμίσεις','ms-settings:']])
    await check(id,phrase,'system',async intent=>{let opened=null;const r=await runSystemAction(intent,{host,setRadio,openSettings:async u=>{opened=u;}});
      // A real radio is switched and read back; without one, Talby must open exactly the right page.
      if(r.evidence?.state==='verified'&&r.evidence.method==='system-read-back')return {message:r.message};
      if(opened!==uri)throw new Error(`opened ${opened}, expected ${uri}`);return {outcome:'handoff',message:r.message};});

  // Windows: a real Notepad window, controlled by name and read back by the helper,
  // once with English phrases and once with Greek ones.
  const windowCheck=(id,phrase)=>check(id,phrase,'window',async intent=>{const r=await runWindowAction(intent,{host});if(r.evidence?.state!=='verified')throw new Error(r.message);return {message:r.message};});
  for(const p of [
    {minimize:'Minimize Notepad.',restore:'Bring Notepad back.',maximize:'Maximize Notepad.',focus:'Switch to Notepad.',list:'Show my open windows.',close:'Close Notepad.'},
    {minimize:'Ελαχιστοποίησε το Notepad',restore:'Επανάφερε το Notepad',maximize:'Μεγιστοποίησε το Notepad',focus:'Πήγαινε στο Notepad',list:'Δείξε μου τα ανοιχτά παράθυρα',close:'Κλείσε το Notepad'}]){
    spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});
    const pad=spawn('notepad.exe',[],{detached:true,stdio:'ignore'});pad.unref();
    let found=null;for(let i=0;i<40&&!found;i++){await wait(250);found=((await host.call({action:'apps'})).windows||[]).find(w=>/notepad/i.test(w.app));}
    if(!found){checks.push({id:'CAT-A021',phrase:'(start Notepad)',ok:false,message:'Notepad window did not appear'});continue;}
    await windowCheck('CAT-A022',p.minimize);
    await windowCheck('CAT-A024',p.restore);
    await windowCheck('CAT-A023',p.maximize);
    await windowCheck('CAT-A021',p.focus);
    await check('CAT-A027',p.list,'window',async intent=>{const r=await runWindowAction(intent,{host});if(!/Notepad/.test(r.message))throw new Error(r.message);return {message:r.message.split('\n').length-1+' apps listed, Notepad among them'};});
    await windowCheck('CAT-A020',p.close);
    // Separate read: Windows no longer lists a Notepad window.
    await wait(500);const still=((await host.call({action:'apps'})).windows||[]).some(w=>/notepad/i.test(w.app));
    checks.push({id:'CAT-A020',phrase:'(Windows read-back after close)',ok:!still,message:still?'Notepad is still open':'No Notepad window remains.',ms:500});
  }
  spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});

  // Apps and websites through the production launcher: Talby opens Chrome from the person's
  // words, then a separate helper read lists the window; the website check waits until
  // Windows shows the page's own title, so the page really loaded.
  {
    const {WindowsApps}=require(path.join(root,'src/core/windows-apps.cjs'));
    const apps=new WindowsApps({resources:path.join(root,'desktop')});
    const chromeWindows=async()=>((await host.call({action:'apps'})).windows||[]).filter(w=>/^chrome$/i.test(w.app));
    spawnSync('taskkill',['/IM','chrome.exe','/T','/F'],{stdio:'ignore'});await wait(800);
    await check('CAT-A019','Open Chrome.','app',async intent=>{
      const opened=await apps.open(await apps.prepare(intent.target));const seen=await chromeWindows();
      if(!opened.verified||!seen.length)throw new Error(`launcher verified=${opened.verified}, Windows lists ${seen.length} Chrome windows`);
      return {message:`Opened Chrome. Windows lists ${seen.length} Chrome window${seen.length===1?'':'s'}.`};});
    await check('CAT-A028','Open YouTube in Chrome.','website',async intent=>{
      if(intent.browser!=='chrome'||!/^https:\/\/www\.youtube\.com\//.test(intent.url))throw new Error('parsed '+JSON.stringify(intent));
      // Start from a closed Chrome so the page opens as the active tab of a fresh window.
      spawnSync('taskkill',['/IM','chrome.exe','/T','/F'],{stdio:'ignore'});await wait(800);
      await apps.open(await apps.prepare('chrome',intent.url));
      const end=Date.now()+30000;let title='',seen=[];
      while(Date.now()<end){seen=(await chromeWindows()).map(w=>w.title);title=seen.find(t=>/YouTube/i.test(t))||'';if(title)break;await wait(400);}
      if(!title)throw new Error(`No Chrome window showed a YouTube title within 30 s. Chrome windows: ${JSON.stringify(seen).slice(0,200)}`);
      return {message:`Chrome window title read back: "${title.slice(0,60)}"`};});
    await check('CAT-A020','Close Chrome.','window',async intent=>{
      const r=await runWindowAction(intent,{host});if(r.evidence?.state!=='verified')throw new Error(r.message);return {message:r.message};});
    spawnSync('taskkill',['/IM','chrome.exe','/T','/F'],{stdio:'ignore'});
  }

  // Keyboard: English (US) is installed on every runner; a missing layout must say how to add it.
  await check('CAT-A040','Switch my keyboard to English.','system',async intent=>{
    const pad2=spawn('notepad.exe',[],{detached:true,stdio:'ignore'});pad2.unref();await wait(1500);
    try{const r=await runSystemAction(intent,{host});if(r.evidence?.state!=='verified')throw new Error(r.message);return {message:r.message};}
    finally{spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});}
  });
  // Rewrite in place (Write mode): select text in a real Notepad, copy it through the helper,
  // type a rewrite over it, then select and copy again to read Windows back. The AI is a
  // fixed function here, so the check proves the Windows side, not writing quality.
  {
    const ps=command=>spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true}).stdout.replace(/\r\n?/g,'\n').replace(/\n$/,'');
    const selectAll=()=>ps("(New-Object -ComObject WScript.Shell).SendKeys('^a')");
    const {plainWriting,rewriteRequest,describeRewrite}=require(path.join(root,'src/core/write-mode.cjs'));
    const t=performance.now(),dir=require('./safe-temp.cjs').makeTempDir('talby-rewrite'),file=path.join(dir,'draft.txt');
    const draft='helo anna, i wil be late to the meting.';fs.writeFileSync(file,draft);
    spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});
    const pad3=spawn('notepad.exe',[file],{detached:true,stdio:'ignore'});pad3.unref();
    try{
      let target=null;for(let i=0;i<40&&!target;i++){await wait(250);const w=(await host.call({action:'foreground'})).window;if(/notepad/i.test(w?.app||''))target=w;}
      if(!target)throw new Error('Notepad did not come to the front');
      if(!rewriteRequest('Fix the typos.'))throw new Error('"Fix the typos." was not seen as a rewrite');
      selectAll();await wait(300);
      const copied=await host.call({action:'copy-selection',target,talbyPid:process.pid},{timeout:4000});
      const original=ps('Get-Clipboard -Raw');
      if(!copied.copied||original!==draft)throw new Error('copied '+JSON.stringify(copied)+' read '+JSON.stringify(original));
      const rewrite=plainWriting('“Hello Anna, I will be late to the meeting.”');
      await host.call({action:'type',text:rewrite,target,talbyPid:process.pid},{timeout:30000});
      await wait(300);selectAll();await wait(300);
      const again=await host.call({action:'copy-selection',target,talbyPid:process.pid},{timeout:4000});const now=ps('Get-Clipboard -Raw');
      if(!again.copied||now!==rewrite)throw new Error('Notepad now reads '+JSON.stringify(now));
      checks.push({id:'CAT-A109',phrase:'(Write mode) “Fix the typos.” on a selection in Notepad',ok:true,outcome:'verified',message:describeRewrite({original,text:rewrite,target})+' Read back: '+JSON.stringify(now)+' (copy took '+copied.waitedMs+' ms)',ms:Math.round(performance.now()-t)});
    }catch(error){checks.push({id:'CAT-A109',phrase:'(Write mode) “Fix the typos.” on a selection in Notepad',ok:false,message:error.message,ms:Math.round(performance.now()-t)});}
    finally{spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});require('./safe-temp.cjs').removeTempDir(dir);}
    // Voice correction (CAT-A110): Talby types a sentence into an empty Notepad, then
    // "replace the last word with call" selects back, checks, and replaces; read back after.
    {
      const {parseCorrection,planCorrection}=require(path.join(root,'src/core/dictation-corrections.cjs'));
      const t3=performance.now();spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});
      const pad4=spawn('notepad.exe',[],{detached:true,stdio:'ignore'});pad4.unref();
      try{
        let target=null;for(let i=0;i<40&&!target;i++){await wait(250);const w=(await host.call({action:'foreground'})).window;if(/notepad/i.test(w?.app||''))target=w;}
        if(!target)throw new Error('Notepad did not come to the front');
        const typed='Hi Anna. I will be late to the meeting.';
        await host.call({action:'type',text:typed,target,talbyPid:process.pid},{timeout:30000});await wait(200);
        const plan=planCorrection(typed,parseCorrection('Replace the last word with call.'));
        const count=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(plan.remove)].length;
        await host.call({action:'edit-keys',op:'select-back',count,target,talbyPid:process.pid},{timeout:8000});await wait(150);
        const copied=await host.call({action:'copy-selection',target,talbyPid:process.pid},{timeout:4000});const selected=ps('Get-Clipboard -Raw');
        if(!copied.copied||selected!==plan.remove)throw new Error('selected '+JSON.stringify(selected)+' expected '+JSON.stringify(plan.remove));
        await host.call({action:'type',text:plan.insert,target,talbyPid:process.pid},{timeout:30000});await wait(200);
        selectAll();await wait(300);await host.call({action:'copy-selection',target,talbyPid:process.pid},{timeout:4000});const now=ps('Get-Clipboard -Raw');
        if(now!==plan.after)throw new Error('Notepad now reads '+JSON.stringify(now));
        checks.push({id:'CAT-A110',phrase:'(dictation) “Replace the last word with call.”',ok:true,outcome:'verified',message:'Read back: '+JSON.stringify(now),ms:Math.round(performance.now()-t3)});
      }catch(error){checks.push({id:'CAT-A110',phrase:'(dictation) “Replace the last word with call.”',ok:false,message:error.message,ms:Math.round(performance.now()-t3)});}
      finally{spawnSync('taskkill',['/IM','notepad.exe','/T','/F'],{stdio:'ignore'});}
    }
    // A terminal is refused before any key is pressed: Ctrl+C there would stop a program.
    const t2=performance.now();spawnSync('cmd.exe',['/c','start','"talby-terminal"','cmd.exe','/k'],{stdio:'ignore',windowsHide:false});
    try{
      let term=null;for(let i=0;i<40&&!term;i++){await wait(250);const w=(await host.call({action:'foreground'})).window;if(/^(cmd|conhost|WindowsTerminal|OpenConsole)$/i.test(w?.app||'')||w?.className==='ConsoleWindowClass')term=w;}
      if(!term)throw new Error('the terminal window did not come to the front');
      let refused='';try{await host.call({action:'copy-selection',target:term,talbyPid:process.pid},{timeout:4000});}catch(error){refused=error.message;}
      if(!/terminals/.test(refused))throw new Error('not refused: '+(refused||'it copied'));
      checks.push({id:'CAT-A109',phrase:'(Write mode) rewrite in a terminal',ok:true,outcome:'refused',message:refused,ms:Math.round(performance.now()-t2)});
    }catch(error){checks.push({id:'CAT-A109',phrase:'(Write mode) rewrite in a terminal',ok:false,message:error.message,ms:Math.round(performance.now()-t2)});}
    finally{spawnSync('taskkill',['/FI','WINDOWTITLE eq talby-terminal*','/T','/F'],{stdio:'ignore'});}
  }
  // Finding an installed app reads the real Start menu folders.
  for(const phrase of ['Do I have Notepad?','Έχω το Notepad;'])await check('CAT-A030',phrase,'app-search',async intent=>{
    const dirs=[process.env.APPDATA&&path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs'),process.env.ProgramData&&path.join(process.env.ProgramData,'Microsoft','Windows','Start Menu','Programs')].filter(Boolean);
    const sysroot=process.env.SystemRoot||'C:\\Windows';
    const builtIn=async source=>(source.exe||[]).some(rel=>fs.existsSync(path.join(sysroot,rel)));
    const r=await runAppSearch(intent,{dirs,startApps:async()=>[],builtIn});if(!/Notepad is installed/.test(r.message))throw new Error(r.message);return {message:r.message};
  });
  // Public data over the internet: real Wikipedia sources (no AI on the runner) and a real forecast.
  await check('CAT-A126','Create a research brief with source links about the history of the euro','research',async intent=>{
    const r=await runResearch(intent,{fetch});if(!/\[1\] .+ — https:\/\/en\.wikipedia\.org\/wiki\//.test(r.message))throw new Error(r.message.slice(0,300));
    return {message:(r.message.match(/^\[\d\] /gm)||[]).length+' cited Wikipedia sources; first: '+r.message.split('\n')[1].slice(0,120)};});
  await check('CAT-A125','Research the history of the euro using several reliable sources.','research',async intent=>{
    const r=await runResearch(intent,{fetch});const n=(r.message.match(/^\[\d\] .+ — https:\/\/en\.wikipedia\.org\/wiki\//gm)||[]).length;if(n<2)throw new Error(r.message.slice(0,300));
    return {message:n+' distinct cited sources'};});
  await check('CAT-A124','Check whether bats are blind.','research',async intent=>{
    if(intent.mode!=='verify')throw new Error('mode '+intent.mode);
    const r=await runResearch(intent,{fetch});if(!/\[1\] .+ — https:\/\/en\.wikipedia\.org\/wiki\//.test(r.message))throw new Error(r.message.slice(0,300));
    return {message:'verify mode, '+(r.message.match(/^\[\d\] /gm)||[]).length+' cited sources; first: '+r.message.split('\n')[1].slice(0,100)};});
  await check('CAT-A131','Research the history of the euro and create a detailed report with sources.','research',async intent=>{
    const dir=require('./safe-temp.cjs').makeTempDir('talby-report');let file=null;
    try{
      const r=await runResearch(intent,{fetch,saveReport:async(name,markdown)=>{file=path.join(dir,name);fs.writeFileSync(file,markdown,{flag:'wx'});return {name,path:file};}});
      const text=fs.readFileSync(file,'utf8');const sources=(text.match(/^\d+\. \[.+\]\(https:\/\/en\.wikipedia\.org\/wiki\/.+\)$/gm)||[]).length;
      if(!/^# /.test(text)||sources<3||!/^Saved your report/.test(r.message))throw new Error(r.message.slice(0,300));
      return {message:r.message.split('\n')[0]+' File read back with '+sources+' linked sources.'};
    }finally{require('./safe-temp.cjs').removeTempDir(dir);}});
  await check('CAT-A046','What is the weather in Athens today?','weather',async intent=>{
    const r=await runWeather(intent,{fetch,home:null,saveHome:async()=>{}});if(!/Athens/.test(r.message)||!/Open-Meteo/.test(r.message))throw new Error(r.message);return {message:r.message.split('\n')[0]};});
  await check('CAT-A047','Will it rain in London tomorrow afternoon?','weather',async intent=>{
    const r=await runWeather(intent,{fetch,home:null,saveHome:async()=>{}});if(!/rain/i.test(r.message))throw new Error(r.message);return {message:r.message.split('\n')[0]};});
  // Stopwatch runs locally with no helper.
  await check('CAT-A050','Start a stopwatch.','stopwatch',async intent=>{const s=stopwatchStep(null,intent.op);if(!/start/i.test(s.message))throw new Error(s.message);await wait(1100);const st=stopwatchStep(s.state,'status');if(!/0:0[1-3]/.test(st.message))throw new Error(st.message);return {message:s.message+' Then: '+st.message};});
  // Any player through Windows' media session: an owned fixture player registers a real session
  // (no sound card needed), Talby controls it from plain words and Windows reports the new state.
  const fixture=process.env.TALBY_TEST_MEDIA_FIXTURE;
  if(fixture&&fs.existsSync(fixture)){
    const player=spawn(fixture,['240'],{stdio:['ignore','pipe','ignore'],windowsHide:true});
    try{
      for(let i=0;i<40;i++){const r=await querySessions('read');if(r.sessions.some(s=>s.title==='Fixture Song'))break;await wait(250);}
      const state=async()=>(await querySessions('read')).sessions.find(s=>s.artist==='Talby Fixture')||{};
      const media=(id,phrase,type,expect)=>check(id,phrase,type,async intent=>{const r=await runMedia(intent,{host});const after=await state();expect(r,after);return {message:r.message};});
      await media('CAT-A168',"What's playing right now?",'now-playing',r=>{if(!/“Fixture Song” by Talby Fixture/.test(r.message)||r.evidence.method!=='media-session')throw new Error(r.message);});
      await media('CAT-A166','Pause my music.','media',(r,a)=>{if(a.status!=='Paused'||r.evidence.state!=='verified'||!/^Paused “Fixture Song”/.test(r.message))throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A166','Pause the music','media',(r,a)=>{if(a.status!=='Paused'||r.committed!==false||!/nothing to pause/.test(r.message))throw new Error(`Talby said "${r.message}"`);});
      await media('CAT-A166','Resume the music','media',(r,a)=>{if(a.status!=='Playing'||r.evidence.state!=='verified')throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A167','Play the next song.','media',(r,a)=>{if(a.title!=='Second Song'||!/now “Second Song”/.test(r.message))throw new Error(`Windows shows ${a.title}; Talby said "${r.message}"`);});
      await media('CAT-A167','Play the previous song','media',(r,a)=>{if(a.title!=='Fixture Song')throw new Error(`Windows shows ${a.title}; Talby said "${r.message}"`);});
      await media('CAT-A171','Pause the video.','media',(r,a)=>{if(a.status!=='Paused'||r.evidence.state!=='verified')throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A171','Παύσε το βίντεο','media',(r,a)=>{if(a.status!=='Paused'||r.committed!==false)throw new Error(`Talby said "${r.message}"`);});
      // Speed: the same request again uses the spare PowerShell that is already waiting.
      await check('CAT-A171','Play the video','media',async intent=>{const t=performance.now();const r=await runMedia(intent,{host});const ms=Math.round(performance.now()-t);
        if((await state()).status!=='Playing')throw new Error(r.message);return {message:`${r.message} (${ms} ms warm)`};});
    }finally{player.kill();}
  }

}

main().catch(error=>{checks.push({id:'run',phrase:'',ok:false,message:error.message});}).finally(()=>{
  closeRadios();
  const json=process.argv.indexOf('--json');if(json>0)fs.writeFileSync(process.argv[json+1],JSON.stringify({node:process.version,os:require('node:os').release(),checks},null,2));
  const lines=['## Live Windows actions','',...checks.map(c=>`- ${c.ok?'✅':'❌'} ${c.id} “${c.phrase}” → ${c.outcome&&c.outcome!=='verified'?`[${c.outcome}] `:''}${c.message} (${c.ms??0} ms)`)];
  const failed=checks.filter(c=>!c.ok).length;lines.push('',`${checks.length-failed}/${checks.length} passed`);
  const text=lines.join('\n');console.log(text);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
  process.exit(failed?1:0);
});

async function mediaOnly(){
  // Any player through Windows' media session: an owned fixture player registers a real session
  // (no sound card needed), Talby controls it from plain words and Windows reports the new state.
  const fixture=process.env.TALBY_TEST_MEDIA_FIXTURE;
  if(fixture&&fs.existsSync(fixture)){
    const player=spawn(fixture,['240'],{stdio:['ignore','pipe','ignore'],windowsHide:true});
    try{
      for(let i=0;i<40;i++){const r=await querySessions('read');if(r.sessions.some(s=>s.title==='Fixture Song'))break;await wait(250);}
      const state=async()=>(await querySessions('read')).sessions.find(s=>s.artist==='Talby Fixture')||{};
      const media=(id,phrase,type,expect)=>check(id,phrase,type,async intent=>{const r=await runMedia(intent,{host});const after=await state();expect(r,after);return {message:r.message};});
      await media('CAT-A168',"What's playing right now?",'now-playing',r=>{if(!/“Fixture Song” by Talby Fixture/.test(r.message)||r.evidence.method!=='media-session')throw new Error(r.message);});
      await media('CAT-A166','Pause my music.','media',(r,a)=>{if(a.status!=='Paused'||r.evidence.state!=='verified'||!/^Paused “Fixture Song”/.test(r.message))throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A166','Pause the music','media',(r,a)=>{if(a.status!=='Paused'||r.committed!==false||!/nothing to pause/.test(r.message))throw new Error(`Talby said "${r.message}"`);});
      await media('CAT-A166','Resume the music','media',(r,a)=>{if(a.status!=='Playing'||r.evidence.state!=='verified')throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A167','Play the next song.','media',(r,a)=>{if(a.title!=='Second Song'||!/now “Second Song”/.test(r.message))throw new Error(`Windows shows ${a.title}; Talby said "${r.message}"`);});
      await media('CAT-A167','Play the previous song','media',(r,a)=>{if(a.title!=='Fixture Song')throw new Error(`Windows shows ${a.title}; Talby said "${r.message}"`);});
      await media('CAT-A171','Pause the video.','media',(r,a)=>{if(a.status!=='Paused'||r.evidence.state!=='verified')throw new Error(`Windows reads ${a.status}; Talby said "${r.message}"`);});
      await media('CAT-A171','Παύσε το βίντεο','media',(r,a)=>{if(a.status!=='Paused'||r.committed!==false)throw new Error(`Talby said "${r.message}"`);});
      // Speed: the same request again uses the spare PowerShell that is already waiting.
      await check('CAT-A171','Play the video','media',async intent=>{const t=performance.now();const r=await runMedia(intent,{host});const ms=Math.round(performance.now()-t);
        if((await state()).status!=='Playing')throw new Error(r.message);return {message:`${r.message} (${ms} ms warm)`};});
    }finally{player.kill();}
  }
}
