'use strict';
// Live Windows check for sound (CAT-A371, CAT-A373). Two small programs named like Spotify and VLC play a tone on a virtual
// sound card. Each check starts from the person's own words, goes through Talby's real routing and helper, and is confirmed
// by what comes out of the sound card: Windows' own output meter, not the value that was just written.
// Usage: node scripts/sound-live-check.cjs [--json out.json] [--need-sound] [--yes outside CI]
require('./link-guard.cjs').assertPackageClean();
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
if(process.platform!=='win32'){console.error('Run this on Windows.');process.exit(2);}
if(!process.env.CI&&!process.argv.includes('--yes')){console.error('This check changes the volume and mutes apps. Run it on CI, or add --yes on a test machine.');process.exit(2);}
const root=path.resolve(__dirname,'..');
const {interpretRequest}=require(path.join(root,'src/core/request-routing.cjs'));
const {validateAction,validateActionResult}=require(path.join(root,'src/core/action-registry.cjs'));
const {SystemHost,runSystemAction}=require(path.join(root,'src/core/system-controls.cjs'));
const host=new SystemHost({resources:path.join(root,'desktop'),manifest:require(path.join(root,'src/system-host-manifest.json'))});
const wait=ms=>new Promise(r=>setTimeout(r,ms)),checks=[],players=[];
const sound=()=>host.call({action:'sound'});
const level=async app=>(await host.call({action:'app-volume',apps:[app],delta:0})).apps[0];

async function player(dir,name){
  const exe=path.join(dir,name+'.exe'),csc=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execFileSync(csc,['/nologo','/target:exe','/platform:x64','/out:'+exe,path.join(root,'tests/fixtures/sound/SoundFixture.cs')],{windowsHide:true});
  const child=spawn(exe,[],{stdio:['pipe','pipe','inherit'],windowsHide:true});players.push(child);
  await Promise.race([new Promise(r=>child.stdout.once('data',r)),wait(8000)]);
}
async function check(id,phrase,verify,action){
  const t=performance.now();let ms=null;
  try{
    const intent=validateAction(action||interpretRequest(phrase));if(intent.type!=='system')throw new Error('Understood as '+intent.type);
    const r=validateActionResult('system',await runSystemAction(intent,{host,openSettings:async()=>{}}),intent);ms=Math.round(performance.now()-t);
    await wait(250);await verify(r);checks.push({id,phrase,ok:true,message:r.message,ms});return r;
  }catch(error){checks.push({id,phrase,ok:false,message:error.message,ms});return {};}
}
const expect=(ok,why)=>{if(!ok)throw new Error(why);};
async function heard(want,why){let now=null;for(let i=0;i<8;i++){now=await sound();if(now.playing===want)return;await wait(150);}throw new Error(`${why}: the output meter says playing=${now?.playing}`);}

async function main(){
  const now=await sound();
  if(!now.present){
    await check('CAT-A371',"The sound isn't working.",r=>expect(/can’t find any speakers/.test(r.message),r.message));
    if(process.argv.includes('--need-sound'))checks.push({id:'setup',phrase:'(a sound card)',ok:false,message:'Windows has no sound output, so the volume checks could not run.'});
    return;
  }
  checks.push({id:'setup',phrase:'(a sound card)',ok:true,message:`${now.output}, ${now.volume.level}%`});
  // Which speakers, and going to the others and back (CAT-A393). Windows is asked again after each step.
  {
    const outputs=async()=>(await host.call({action:'output'})).devices,current=async()=>(await outputs()).find(d=>d.current)?.name,all=await outputs(),first=await current();
    await check('CAT-A393','What am I listening on?',r=>expect(r.message.includes(first),r.message));
    if(all.length===2){
      const moved=await check('CAT-A393','Switch speakers.',async r=>{const at=await current();expect(at!==first&&r.message==='The sound now plays through '+at+'.',r.message+' / now '+at);});
      if(moved.undo)await check('CAT-A393','(undo)',async()=>expect(await current()===first,'not back on '+first),moved.undo);
      else checks.push({id:'CAT-A393',phrase:'(undo)',ok:false,message:'Nothing to undo.'});
    }else{const same=await host.call({action:'output',id:all.find(d=>d.current).id});checks.push({id:'CAT-A393',phrase:`(${all.length} output, so only asking Windows to keep it)`,ok:same.verified===true,message:first});}
    await check('CAT-A393','Switch to my headphones.',r=>expect(/^I don’t see any headphones connected/.test(r.message),r.message));
    const mic=await host.call({action:'microphone'});
    await check('CAT-A393','Is my mic muted?',r=>expect(mic.present?/muted in Windows|is on in Windows|didn’t say/.test(r.message):/doesn’t see a microphone/.test(r.message),r.message));
  }
  await host.call({action:'volume',level:60});
  await check('CAT-A371','There is no sound.',r=>expect(/nothing is playing right now/.test(r.message)&&r.message.includes(now.output),r.message));
  const dir=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'talby-sound-'));
  await player(dir,'Spotify');await player(dir,'vlc');await wait(1200);
  await heard(true,'two players hum');
  await check('CAT-A371','Why is there no sound?',r=>expect(/^Sound is playing right now/.test(r.message),r.message));
  // Muted, then put right.
  const muted=await check('CAT-A033','Mute my computer.',async r=>{expect((await sound()).volume.muted===true,'not muted');expect(r.undo?.control==='unmute','muting can be undone');});
  await check('CAT-A371',"The sound isn't working.",async r=>{expect(/was muted\. It’s back on, at 60%/.test(r.message),r.message);expect((await sound()).volume.muted===false,'still muted');});
  if(muted.undo){await host.call({action:'mute',muted:true});await check('CAT-A033','(undo the mute)',async()=>expect((await sound()).volume.muted===false,'still muted'),muted.undo);}
  await host.call({action:'volume',level:3});
  await check('CAT-A371',"I can't hear anything.",async r=>{expect(/was only 3%/.test(r.message),r.message);expect((await sound()).volume.level===40,'volume not raised');});
  // Homing in (CAT-A413): louder, too much, a bit more, each read after the ones before.
  {
    await host.call({action:'volume',level:40});const said=[],want=[50,45,47];
    for(const [i,phrase] of ['Louder.','Too much.','A bit more.'].entries()){const next=interpretRequest(phrase,{messages:said.map(text=>({role:'user',text}))});said.push(phrase);
      await check('CAT-A413',phrase,async()=>{const at=(await sound()).volume.level;expect(Math.abs(at-want[i])<=1,'at '+at+'%, not '+want[i]+'%');},next);}
    await host.call({action:'volume',level:40});
  }
  // One app at a time.
  const down=await check('CAT-A373','Turn Spotify down.',async r=>{expect(r.message==='Spotify is at 80%.',r.message);expect((await level('vlc')).level===100,'VLC changed too');expect((await sound()).volume.level===40,'the PC volume changed');});
  if(down.undo)await check('CAT-A373','(undo)',async()=>expect((await level('spotify')).level===100,'not back at 100%'),down.undo);
  await check('CAT-A373','Set VLC to 30 percent.',async()=>expect((await level('vlc')).level===30,'VLC is not at 30%'));
  const only=await check('CAT-A373','Mute everything except Spotify.',async r=>{expect(/^Only Spotify has sound now/.test(r.message)&&/VLC/.test(r.message),r.message);expect((await level('vlc')).muted===true,'VLC is not muted');await heard(true,'Spotify is still heard');});
  await check('CAT-A373','Mute Spotify.',async()=>heard(false,'both are muted, so nothing comes out'));
  await check('CAT-A373','Turn VLC down.',async r=>{expect(/still muted/.test(r.message),r.message);expect((await level('vlc')).muted===true,'turning it down unmuted it');});
  if(only.undo)await check('CAT-A373','Unmute everything.',async()=>{await heard(true,'both are back');expect((await level('vlc')).muted===false,'VLC is still muted');});
  await check('CAT-A373','Mute Discord.',()=>expect(false,'Discord is not running, so this must not succeed')).then(()=>{const last=checks.at(-1);if(/isn’t playing anything/.test(last.message))Object.assign(last,{ok:true,message:'Said so: '+last.message});});
}
main().catch(e=>checks.push({id:'run',phrase:'(the check itself)',ok:false,message:e.message})).finally(()=>{
  for(const p of players)try{p.stdin.end();}catch{}
  host.stop();for(const c of checks)console.log(`${c.ok?'PASS':'FAIL'} ${c.id} ${c.phrase} ${c.ms!=null?c.ms+' ms ':''}| ${c.message}`);
  const at=process.argv.indexOf('--json');if(at>0)fs.writeFileSync(process.argv[at+1],JSON.stringify({checks},null,1));
  const bad=checks.filter(c=>!c.ok).length;console.log(`${checks.length-bad} of ${checks.length} passed.`);setTimeout(()=>process.exit(bad?1:0),300);
});
