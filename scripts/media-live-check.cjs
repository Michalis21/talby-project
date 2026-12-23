'use strict';
// Live Windows check for music, media and meetings (CAT-A166 to A171). A test player
// (tests/fixtures/media/MediaFixture.cs) shares a playlist with Windows' media flyout the way
// real players do. Each check starts from the person's own words, goes through Talby's real
// request routing and the production media executor, and is then confirmed twice: by a
// separate read of Windows' media sessions, and by the button the player itself says it got.
// Windows only: run on CI or a test machine (it controls whatever is playing).
// Usage: node scripts/media-live-check.cjs [--json out.json] [--yes outside CI]
require('./link-guard.cjs').assertPackageClean();
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
if(process.platform!=='win32'){console.error('Run this on Windows.');process.exit(2);}
if(!process.env.CI&&!process.argv.includes('--yes')){console.error('This check pauses and skips whatever is playing. Run it on CI, or add --yes on a test machine.');process.exit(2);}
const root=path.resolve(__dirname,'..');
const {interpretRequest}=require(path.join(root,'src/core/request-routing.cjs'));
const {runMedia}=require(path.join(root,'src/core/media-controls.cjs'));
const {mediaSession,warmShell}=require(path.join(root,'src/core/media-session.cjs'));
const {validateActionResult}=require(path.join(root,'src/core/action-registry.cjs'));
const {SystemHost,runSystemAction}=require(path.join(root,'src/core/system-controls.cjs'));
const host=new SystemHost({resources:path.join(root,'desktop'),manifest:require(path.join(root,'src/system-host-manifest.json'))});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const checks=[];

function compileFixture(dir){
  const windir=process.env.SystemRoot||'C:\\Windows',framework=path.join(windir,'Microsoft.NET/Framework64/v4.0.30319');
  const meta=path.join(windir,'System32/WinMetadata');
  const winmd=fs.readdirSync(meta).filter(f=>/\.winmd$/i.test(f)).map(f=>'/reference:'+path.join(meta,f));
  // Facades let the .NET Framework compiler read Windows Runtime metadata.
  const refRoot=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Reference Assemblies/Microsoft/Framework/.NETFramework');
  let versions=[];try{versions=fs.readdirSync(refRoot).filter(v=>/^v4\./.test(v)).sort().reverse();}catch{}
  const facade=name=>[path.join(windir,`Microsoft.NET/assembly/GAC_MSIL/${name}/v4.0_4.0.0.0__b03f5f7f11d50a3a/${name}.dll`),...versions.map(v=>path.join(refRoot,v,'Facades',name+'.dll'))].find(f=>fs.existsSync(f));
  const facades=['System.Runtime','System.Runtime.InteropServices.WindowsRuntime'].map(name=>{const f=facade(name);if(!f)throw new Error('No '+name+' facade found for the test player.');return '/reference:'+f;});
  const binary=path.join(dir,'TalbyMediaFixture.exe');
  // Windows Runtime events need the Roslyn compiler that ships with Visual Studio (on every
  // GitHub Windows runner); the old .NET Framework compiler can't subscribe to them.
  const vswhere=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Microsoft Visual Studio/Installer/vswhere.exe');
  let csc='';try{csc=execFileSync(vswhere,['-latest','-products','*','-find','MSBuild\\**\\Roslyn\\csc.exe'],{encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/)[0];}catch{}
  if(!csc||!fs.existsSync(csc))throw new Error('The test player needs the Roslyn C# compiler from Visual Studio Build Tools.');
  execFileSync(csc,['/noconfig','/nostdlib-','/reference:'+path.join(framework,'mscorlib.dll'),'/reference:'+path.join(framework,'System.dll'),'/nologo','/target:exe','/platform:x64','/reference:'+path.join(framework,'System.Runtime.WindowsRuntime.dll'),...facades,...winmd,'/out:'+binary,path.join(root,'tests/fixtures/media/MediaFixture.cs')],{stdio:'pipe',windowsHide:true});
  return binary;
}

async function main(){
  const dir=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'talby-media-'));
  let binary;try{binary=compileFixture(dir);}catch(e){console.error('Test player build failed:',String(e.stdout||e.message).slice(0,2000));process.exit(1);}
  const fixture=spawn(binary,[],{stdio:['pipe','pipe','inherit'],windowsHide:true});
  const buttons=[];let buffer='';
  fixture.stdout.on('data',c=>{buffer+=c;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i).trim();buffer=buffer.slice(i+1);try{buttons.push(JSON.parse(line));}catch{}}});
  const mine=s=>s.title?.startsWith('Talby Test Song');
  const read=async()=>((await mediaSession('status')).sessions||[]).find(mine)||null;
  // Wait until Windows lists the test player's session.
  let seen=null;for(let i=0;i<60&&!seen;i++){await wait(250);seen=await read().catch(()=>null);}
  if(!seen){checks.push({id:'setup',phrase:'(test player shares its media with Windows)',ok:false,message:'Windows never listed the test player. Received: '+JSON.stringify(buttons)});return finish(fixture);}
  checks.push({id:'setup',phrase:'(test player shares its media with Windows)',ok:true,message:`Windows lists “${seen.title}” (${seen.status}) from ${seen.app}.`});

  // One check: the words → real routing → production executor → result contract → separate read-backs.
  async function check(id,phrase,expect){
    const t=performance.now(),before=buttons.length;
    try{
      const intent=interpretRequest(phrase);
      if(!['media','now-playing'].includes(intent.type))throw new Error('routed as '+JSON.stringify(intent));
      const result=await runMedia(intent,{host});
      validateActionResult(intent.type,result,intent);
      await wait(150);const after=await read(),got=buttons.slice(before).map(b=>b.button);
      const problem=expect({result,after,got,intent});if(problem)throw new Error(problem+` · Talby said “${result.message}” · Windows reads ${JSON.stringify(after)} · player got ${JSON.stringify(got)}`);
      checks.push({id,phrase,ok:true,message:result.message,ms:Math.round(performance.now()-t)});
    }catch(error){checks.push({id,phrase,ok:false,message:error.message,ms:Math.round(performance.now()-t)});}
  }
  const ok=(cond,why)=>cond?null:why;
  const verified=r=>r.evidence?.state==='verified'&&r.evidence.method==='media-session';
  const title=n=>`Talby Test Song ${n}`;

  await check('CAT-A168',"What's playing right now?",({result})=>ok(verified(result)&&result.message.includes(title('One'))&&/Talby Fixture Band/.test(result.message),'not the playing song'));
  await check('CAT-A166','Pause my music.',({result,after,got})=>ok(verified(result)&&after?.status==='Paused'&&got.join()==='Pause'&&result.message.includes(title('One')),'not paused'));
  await check('CAT-A166','Pause my music.',({result,after,got})=>ok(result.evidence?.state==='unchanged'&&after?.status==='Paused'&&got.length===0,'a second “pause” must not resume'));
  await check('CAT-A168','Τι παίζει τώρα;',({result})=>ok(/^Paused in /.test(result.message)&&result.message.includes(title('One')),'paused song not reported as paused'));
  await check('CAT-A166','Resume the music.',({result,after,got})=>ok(verified(result)&&after?.status==='Playing'&&got.join()==='Play','not playing'));
  await check('CAT-A167','Play the next song.',({result,after,got})=>ok(verified(result)&&after?.title===title('Two')&&got.join()==='Next'&&result.message.includes(title('Two')),'track did not change'));
  await check('CAT-A167','Επόμενο τραγούδι',({result,after})=>ok(verified(result)&&after?.title===title('Three'),'track did not change (Greek)'));
  await check('CAT-A167','Previous song.',({result,after,got})=>ok(verified(result)&&after?.title===title('Two')&&got.join()==='Previous','did not go back'));
  await check('CAT-A171','Pause the video.',({result,after,got})=>ok(verified(result)&&after?.status==='Paused'&&got.join()==='Pause','video not paused'));
  await check('CAT-A171','Play the video.',({result,after})=>ok(verified(result)&&after?.status==='Playing','video not resumed'));
  await check('CAT-A171','Παύσε το βίντεο',({result,after})=>ok(verified(result)&&after?.status==='Paused','video not paused (Greek)'));
  await check('CAT-A171','Συνέχισε τη μουσική',({result,after})=>ok(verified(result)&&after?.status==='Playing','not resumed (Greek)'));
  // The end of the song (CAT-A443): close to the end, the real player is paused before the next song can start.
  {const {AfterSong,windowsPlayer}=require(path.join(root,'src/core/after-song.cjs')),t=performance.now();let said='',message='';
    try{await runMedia(interpretRequest('Skip to 9:52.'),{host});await wait(300);
      const intent=interpretRequest('Stop after this song.');if(intent.topic!=='after-song')throw new Error('routed as '+JSON.stringify(intent));
      const watch=new AfterSong({...windowsPlayer(),tell:m=>{message=m;},run:()=>{}});said=await watch.start(intent);
      for(let i=0;i<80&&!message;i++)await wait(250);
      const end=await windowsPlayer().place(),took=Math.round(performance.now()-t);
      checks.push({id:'CAT-A443',phrase:'Stop after this song.',ok:/^I’ll pause it when “Talby Test Song/.test(said)&&/is over, so I paused it there/.test(message)&&end?.session.status==='Paused'&&took>5500&&took<16000,message:`${said} → ${message} (${end?.session.status} at ${end?.at} of ${end?.end})`,ms:took});
    }catch(error){checks.push({id:'CAT-A443',phrase:'Stop after this song.',ok:false,message:error.message+' · '+said,ms:Math.round(performance.now()-t)});}
    await runMedia(interpretRequest('Skip to 5:00.'),{host}).catch(()=>{});await runMedia(interpretRequest('Resume the music.'),{host}).catch(()=>{});await wait(300);}
  // Moving inside the song (CAT-A369): it stands at 5:00 of 10:00. The player reports the second it was sent to.
  const near=(got,want)=>got.length===1&&/^Seek:/.test(got[0])&&Math.abs(Number(got[0].slice(5))-want)<=8;let sought=null;
  await check('CAT-A369','Skip to 2:30.',({result,got})=>{sought=result;return ok(verified(result)&&near(got,150)&&/^Now at 2:3\d in /.test(result.message),'not at 2:30');});
  await check('CAT-A369','Go ahead two minutes and 30 seconds.',({result,got})=>{sought=result;return ok(verified(result)&&near(got,300)&&/^Went ahead 2 minutes and 30 seconds/.test(result.message),'not 2:30 further');});
  await check('CAT-A369','What did he say?',({result,got})=>{sought=result;return ok(verified(result)&&near(got,285)&&/^Went back 15 seconds/.test(result.message),'not 15 seconds back');});
  {const before=buttons.length;const back=await runMedia(sought.undo||{},{host}).catch(e=>e);await wait(150);const got=buttons.slice(before).map(b=>b.button);
    checks.push({id:'CAT-A369',phrase:'(undo returns to the spot it left)',ok:near(got,300),message:back.message+' · player got '+JSON.stringify(got)});}
  await check('CAT-A369','Start the video over.',({result,got})=>ok(verified(result)&&near(got,0)&&/^Back to the start/.test(result.message),'not at the start'));
  // Shuffle and repeat (CAT-A380): the player reports the state it was given.
  let shuffled=null;
  await check('CAT-A380','Shuffle my music.',({result,got})=>{shuffled=result;return ok(verified(result)&&got.join()==='Shuffle:True'&&/^Shuffle is on in /.test(result.message),'shuffle not on');});
  await check('CAT-A380','Turn shuffle on.',({result,got})=>ok(result.evidence?.state==='unchanged'&&!got.length&&/already on/.test(result.message),'asked again though it was on'));
  {const before=buttons.length;const back=await runMedia(shuffled?.undo||{},{host}).catch(e=>e);await wait(150);const got=buttons.slice(before).map(b=>b.button);
    checks.push({id:'CAT-A380',phrase:'(undo restores shuffle)',ok:got.join()==='Shuffle:False',message:back.message+' · player got '+JSON.stringify(got)});}
  await check('CAT-A380','Put this song on repeat.',({result,got})=>ok(verified(result)&&got.join()==='Repeat:Track'&&/is on repeat\.$/.test(result.message),'song not repeated'));
  await check('CAT-A380','Repeat the playlist.',({result,got})=>ok(verified(result)&&got.join()==='Repeat:List','list not repeated'));
  await check('CAT-A380','Stop repeating.',({result,got})=>ok(verified(result)&&got.join()==='Repeat:None','still repeating'));
  await check('CAT-A171','Stop the video.',({result,after,got})=>ok(verified(result)&&['Stopped','Paused'].includes(after?.status)&&got.join()==='Stop','not stopped'));

  // Music volume (CAT-A169): the system volume, read back from Windows. Without a speaker
  // Talby must say so and claim no level.
  {const t=performance.now();const phrase='Turn the music down.';
    try{
      const intent=interpretRequest(phrase);if(intent.type!=='system'||intent.control!=='volume-down')throw new Error('routed as '+JSON.stringify(intent));
      const before=(await host.call({action:'status'})).volume;
      if(before){await host.call({action:'volume',level:60});const r=await runSystemAction(intent,{host});const after=(await host.call({action:'status'})).volume;
        if(!(after.level<60)||!r.message.includes(after.level+'%'))throw new Error(`Windows reads ${after.level}%, Talby said “${r.message}”`);
        await host.call({action:'volume',level:before.level}).catch(()=>{});checks.push({id:'CAT-A169',phrase,ok:true,message:r.message+` (Windows reads ${after.level}%, from 60%)`,ms:Math.round(performance.now()-t)});}
      else{let honest=false,message='';try{await runSystemAction(intent,{host});}catch(e){message=e.message;honest=/speaker|headphone|audio/i.test(message);}
        checks.push({id:'CAT-A169',phrase,ok:honest,outcome:'honest-unavailable',message:honest?message:'No audio device, and Talby did not say so: '+message,ms:Math.round(performance.now()-t)});}
    }catch(error){checks.push({id:'CAT-A169',phrase,ok:false,message:error.message});}
  }

  // The player closes: Talby must say nothing is playing, not claim a pause or press a key.
  fixture.stdin.end();await new Promise(r=>fixture.once('exit',r));
  for(let i=0;i<20&&await read().catch(()=>null);i++)await wait(250);
  await check('CAT-A166','Pause my music.',({result,after,got})=>ok(!after&&got.length===0&&result.evidence?.state==='unchanged'&&/^Nothing is playing/.test(result.message),'no player: must say nothing is playing'));
  return finish(null);
}
function finish(fixture){
  try{fixture?.kill();}catch{}warmShell.close();
  const failed=checks.filter(c=>!c.ok);
  for(const c of checks)console.log(`${c.ok?'PASS':'FAIL'} ${c.id} ${c.phrase} · ${c.message}${c.ms!=null?` · ${c.ms} ms`:''}`);
  const out=process.argv.indexOf('--json');if(out>0)fs.writeFileSync(process.argv[out+1],JSON.stringify({checks,os:os.release(),at:new Date().toISOString()},null,2));
  console.log(`${checks.length-failed.length}/${checks.length} media checks passed.`);
  process.exitCode=failed.length?1:0;
}
main().catch(e=>{console.error(e);warmShell.close();process.exitCode=1;});
