'use strict';
// "Nobody can hear me", "My laptop is hot", "My battery drains fast", "My disk is full", "Is my computer safe?" (CAT-A440).
// Say the complaint, not the setting. Talby looks at everything that usually causes it, in the order a friend would,
// puts right what is safe to put right, and names the one next step. Signature: it finds the real cause (which app is
// working the PC hard, which switch is blocking the microphone) instead of opening a page or listing ten tips.
// Nothing is closed, deleted or sent. Only names, sizes and switches are read, and nothing is kept.
const {labelFor}=require('./window-control.cjs');
const ABOUT=Object.freeze(['unheard','hot','drain','full','safe']);
const re=s=>new RegExp(`^(?:${s})$`);
const PC='(?:pc|computer|laptop|machine|notebook)',MIC='(?:microphone|mic|mike)',SO='(?:(?:so|very|really|too|way too|super|getting|getting too|getting really|running|always|constantly) )*',NOW='(?: (?:right now|now|again|today|all the time|lately|so much|so loud))?';
const PEOPLE="(?:no ?body|no one|they|people|everyone|everybody|the others?|others|my (?:friends?|team|boss|colleagues?|mom|mum|dad|teacher))",CANT="(?:can ?not|can't|cant|couldn't|don't|do not|doesn't)";
const PLACE='(?: (?:on|in|during|over) (?:the |my |a |this )?(?:call|meeting|video call|zoom|teams|discord|google meet|meet|skype|whatsapp|game))?';
const WORDS=[
  ['unheard',re(`(?:why )?(?:no ?body|no one) (?:can hear|hears) me${PLACE}${NOW}|(?:why )?${CANT} ${PEOPLE} hear me${PLACE}${NOW}|(?:why )?${PEOPLE} ${CANT} hear me${PLACE}${NOW}|(?:why (?:is|isn't) )?my ${MIC} (?:is |'s |isn't |is not |not |doesn't |does not |won't |stopped |has stopped )?(?:not )?(?:working|work|muted?|broken|dead|picking (?:me |anything )?up|pick (?:me |anything )?up)${PLACE}${NOW}|fix (?:my |the )?${MIC}|(?:they say )?i'm (?:on mute|muted)${PLACE}`)],
  ['hot',re(`(?:my |the |this )?${PC} (?:is |'s |gets |feels |keeps )${SO}(?:hot|warm|overheating|burning(?: up)?|loud|noisy)${NOW}|why (?:is|are) (?:my |the |this )?(?:${PC}|fan|fans|it) (?:so |always |running |getting )*(?:hot|warm|loud|noisy|overheating)${NOW}|(?:my |the |this )?(?:${PC}'?s? )?(?:fan|fans) (?:is|are|'s|sounds?|keeps?|won't|gets?) ${SO}(?:loud|noisy|spinning|running|crazy|going crazy|stop|on|full speed|on full speed|like a jet(?: engine)?)${NOW}|(?:my )?${PC} (?:is )?overheat(?:s|ing)${NOW}`)],
  ['drain',re(`(?:my |the )?(?:${PC}(?:'s)? )?battery (?:is |'s )?(?:drain(?:s|ing)|dies|dying|runs out|running out|goes down|going down|empties|discharg(?:es|ing)) ${SO}(?:fast|quickly|quick|too fast|so fast)${NOW}|(?:my |the )?battery (?:doesn't|does not|won't|never) lasts? ?(?:long|at all|very long)?${NOW}|why (?:is|does) (?:my |the )?battery (?:so bad|(?:drain(?:ing)?|dying|die|go down|going down|run out|running out)(?: so)?(?: fast| quickly)?)${NOW}|(?:what(?:'s| is)|which app is) (?:draining|eating|killing|using(?: up)?) (?:up )?(?:all )?(?:my |the )?battery${NOW}|(?:make|help) my battery last(?: longer)?`)],
  ['full',re(`(?:my |the )?(?:${PC}(?:'s)? )?(?:disk|drive|hard drive|hard disk|ssd|storage|c drive|${PC}|disk space) (?:is |'s )(?:almost |nearly |completely |so |too |getting )*full${NOW}|(?:i'm|i am|i've|i have|my ${PC} is|windows says i'm|windows says i am) (?:almost |nearly |running )?(?:run )?(?:out of|low on) (?:disk |storage |hard drive )?(?:space|storage)|(?:there's |i have |there is )?(?:not enough|no) (?:disk |storage )?space(?: left)?(?: on my ${PC})?|(?:what(?:'s| is) (?:filling|eating)(?: up)? (?:my |the )?(?:disk|drive|storage|space|hard drive))`)],
  ['safe',re(`(?:is|am) (?:(?:my |this |the )?(?:${PC}|windows)|i) (?:safe|protected|secure|infected|clean|virus[ -]free)(?: from viruses)?${NOW}|(?:do i|does (?:my |this )?${PC}) have (?:a |any )?(?:virus(?:es)?|malware|antivirus|virus protection)${NOW}|(?:is|did) (?:my |the )?(?:antivirus|virus protection|virus scanner|windows defender|defender|firewall) (?:on|working|running|up to date|active|ok|okay)${NOW}|check (?:my |the |this )?${PC} for (?:viruses|a virus|malware)|(?:i think )?i (?:have|got|might have) a virus|when was my last virus scan`)]
];
function parseWrong(text){
  if(typeof text!=='string'||text.length>120)return null;
  const s=text.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').replace(/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:help|ugh|oh no|hey|so|well|ok|okay|please|damn|man)[,!]* )*/,'').replace(/,? (?:please|talby|help|for some reason)$/,'').trim();
  const hit=WORDS.find(([,r])=>r.test(s));return hit?{type:'system',control:'check',about:hit[0]}:null;
}
function validateWrong(step){
  if(!ABOUT.includes(step.about)||Object.keys(step).some(k=>!['type','control','about'].includes(k)))throw new Error('Talby can’t check that.');
  return {type:'system',control:'check',about:step.about};
}
const LABELS=Object.freeze({unheard:'Find out why nobody can hear you, and unmute the microphone if Windows muted it',hot:'See which app is working the PC hard',drain:'See what is using the battery',full:'See what is filling the disk',safe:'Read whether Windows’ virus protection is on'});
const describeWrong=a=>LABELS[a.about];

// ---- Nobody can hear me ----
const STORE='Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
const said=out=>/^\s+Value\s+REG_SZ\s+(\w+)/im.exec(out)?.[1]?.toLowerCase();
async function micBlocked(run,signal){
  const ask=async key=>{try{return said(await run('reg.exe',['query',key,'/v','Value'],{signal,timeout:3000}))==='deny';}catch(error){if(signal?.aborted)throw error;return false;}};
  const [pc,all,desktop]=await Promise.all([ask('HKLM\\'+STORE),ask('HKCU\\'+STORE),ask('HKCU\\'+STORE+'\\NonPackaged')]);
  return pc||all?'all':desktop?'desktop':'';
}
// The shortcut each call app gives for its own mute button.
const OWN_MUTE=[[/teams/i,'Ctrl+Shift+M'],[/zoom/i,'Alt+A'],[/discord/i,'Ctrl+Shift+M'],[/webex/i,'Ctrl+M'],[/slack/i,'Ctrl+Shift+Space']];
async function unheard({host,run,signal,openPage,readUses}){
  const [mic,blocked]=await Promise.all([host.call({action:'microphone'},{signal}),micBlocked(run,signal)]);
  if(!mic?.present)return 'Windows doesn’t see any microphone. Plug it in again, or if it’s a Bluetooth headset, turn it off and on.';
  const name=mic.name||'Your microphone';
  if(blocked){await openPage('microphone');return `Windows is blocking the microphone for ${blocked==='all'?'every app':'desktop apps such as Zoom, Discord and browsers'}. I opened that page: turn on “${blocked==='all'?'Microphone access':'Let desktop apps access your microphone'}”.`;}
  if(mic.muted===true||Number.isInteger(mic.level)&&mic.level<20){
    const now=await host.call({action:'microphone',open:true},{signal});
    if(now?.muted!==false||!(now.level>=20))throw new Error('Windows kept the microphone muted. A switch or key on the headset itself may be holding it.');
    return `${mic.muted?`${name} was muted in Windows.`:`${name} was turned down to ${mic.level}% in Windows.`} It’s on now, at ${now.level}%. Try again.`;
  }
  let using=[];try{using=(await readUses()).filter(u=>!u.stop&&!u.own).map(u=>u.name);}catch(error){if(signal?.aborted)throw error;}
  if(!using.length)return `${name} is on and Windows lets apps use it, but no app is listening to it right now. In the call’s own sound settings, choose “${name}”.`;
  const key=OWN_MUTE.find(([r])=>r.test(using[0]))?.[1];
  return `${name} is on, and ${using[0]} is listening to it, so Windows isn’t the problem. Check the mute button in ${using[0]}${key?` (${key})`:''}, or one on the headset itself.`;
}

// ---- What is working the PC hard ----
// list: [{name, share}] from the helper, share is a percent of the whole processor. Programs of one app count together.
const QUIET=new Set(['idle','system','registry','memory compression','secure system','system idle process']);
const WINDOWS_WORK=new Map([['msmpeng','Windows’ virus scan'],['tiworker','a Windows update'],['trustedinstaller','a Windows update'],['wuauclt','a Windows update'],['searchindexer','Windows’ search index'],['searchprotocolhost','Windows’ search index'],['compattelrunner','a Windows check'],['mrt','Windows’ malware check'],['svchost','Windows itself'],['dwm','Windows itself'],['wmiprvse','Windows itself'],['csrss','Windows itself'],['services','Windows itself'],['lsass','Windows itself']]);
const TALBY=/^(?:talby|electron|talbysystemhost|talbydesktophost)$/;
function whoWorks(data){
  const sum=new Map();
  for(const p of Array.isArray(data?.apps)?data.apps:[]){
    const key=String(p?.name||'').toLowerCase().replace(/\.exe$/,'');if(!key||QUIET.has(key)||!(p.share>0))continue;
    const windows=WINDOWS_WORK.get(key),name=windows||(TALBY.test(key)?'Talby':labelFor(key)),was=sum.get(name)||{name,windows:!!windows,share:0};was.share+=p.share;sum.set(name,was);
  }
  return [...sum.values()].map(p=>({...p,share:Math.round(p.share)})).filter(p=>p.share>=1).sort((a,b)=>b.share-a.share);
}
const sentence=s=>s.charAt(0).toUpperCase()+s.slice(1);
const canClose=p=>p&&!p.windows&&p.name!=='Talby';
function next(top){
  if(top.windows)return top.name==='Windows itself'?'If it stays like this, a restart usually settles it.':'It stops by itself when it’s finished.';
  return top.name==='Talby'?'That’s me, sorry. It should pass in a moment.':`Say “Close ${top.name}” if you’re done with it.`;
}
const workLine=(top,second='')=>`${sentence(top.name)} is working your PC the hardest, with ${top.share}% of the processor.${second} ${next(top)}`;
function hotMessage(data){
  const all=whoWorks(data),top=all[0],busy=Math.round(data?.busy);
  if(!top||top.share<12)return `Nothing is working your PC hard right now: the processor is ${Number.isFinite(busy)?busy:0}% busy. If it stays hot or loud, check that its air vents are clear, and don’t use a laptop on a bed or a cushion.`;
  const second=all[1]?.share>=10?` ${sentence(all[1].name)} is next, with ${all[1].share}%.`:'';
  return workLine(top,second);
}
function drainMessage(data,status){
  const all=whoWorks(data),top=all.find(p=>p.share>=5),bright=status?.brightness,battery=status?.battery;
  if(!battery||battery.present===false)return 'This PC has no battery, so there is nothing to drain.';
  const why=[];
  if(top)why.push(`${sentence(top.name)} is using the most power right now, with ${top.share}% of the processor.${canClose(top)?` Say “Close ${top.name}” if you’re done with it.`:''}`);
  if(Number.isInteger(bright)&&bright>=70)why.push(`The screen is at ${bright}%, and that uses a lot too. Say “Set the brightness to 50%”.`);
  return `${why.length?why.join(' '):'Nothing unusual is using power right now.'} ${why.length>1?'':'Say “Turn on battery saver” to make it last longer. '}To see if the battery is worn, say “Battery health”.`;
}

// ---- What is filling the disk ----
const size=bytes=>{const gb=bytes/1e9;return gb>=10?Math.round(gb)+' GB':gb>=1?gb.toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB';};
function fullMessage(disk,{bin,downloads}={}){
  if(!(disk?.total>0))return 'Windows did not report the free space.';
  const pct=Math.round(disk.free/disk.total*100),parts=[];
  if(bin?.size>=5e7)parts.push([bin.size,`${size(bin.size)} in the Recycle Bin (say “Open the Recycle Bin”)`]);
  if(downloads?.bytes>=2e8)parts.push([downloads.bytes,`${downloads.partial?'more than ':''}${size(downloads.bytes)} in Downloads (say “What are the biggest files in Downloads”)`]);
  parts.sort((a,b)=>b[0]-a[0]);
  const head=pct>=15&&disk.free>2e10?`It isn’t full: ${size(disk.free)} of ${size(disk.total)} is free.`:`You have ${size(disk.free)} left out of ${size(disk.total)}.`;
  return `${head} ${parts.length?`The quickest place${parts.length>1?'s':''} to win space back: ${parts.map(p=>p[1]).join(', and ')}.`:'The Recycle Bin and Downloads are nearly empty. Say “Free up space” to see what Windows can clean.'}`;
}

// ---- Is my computer safe? ----
// Windows' own answer (Get-MpComputerStatus), read without administrator rights.
function safeMessage(s,now=Date.now()){
  const days=v=>Number.isFinite(v)&&v>=0&&v<4e9?v:null,ago=d=>d===0?'today':d===1?'yesterday':`${d} days ago`;
  const scan=[days(s.quick),days(s.full)].filter(v=>v!==null).sort((a,b)=>a-b)[0],list=days(s.list),age=scan===undefined?'':` The last scan was ${ago(scan)}.`;
  if(s.other)return `${s.other} protects this PC, so Windows’ own virus scanner is resting. Open ${s.other} to see if it’s up to date.`;
  if(!s.on)return 'Not fully: Windows’ virus protection is off. Say “Open Windows Security” and turn on “Real-time protection”.';
  if(list!==null&&list>7)return `Mostly: virus protection is on, but its list of known viruses is ${list} days old. Say “Check for updates”.${age}`;
  return `Yes. Windows’ virus protection is on${list===null?'':list<=1?' and up to date':`, and its list is ${list} days old`}.${age}`;
}
const DEFENDER="$ErrorActionPreference='Stop';$s=Get-MpComputerStatus;$o='';try{$o=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct|Where-Object{$_.displayName -notmatch 'Defender' -and (($_.productState -shr 12) -band 15) -eq 1}|Select-Object -First 1 -ExpandProperty displayName)}catch{};[pscustomobject]@{on=[bool]($s.AntivirusEnabled -and $s.RealTimeProtectionEnabled);list=[long]$s.AntivirusSignatureAge;quick=[long]$s.QuickScanAge;full=[long]$s.FullScanAge;other=[string]($o|Select-Object -First 1)}|ConvertTo-Json -Compress";

async function runWrong(about,{host,run,signal,openPage,readUses,disk,downloads}){
  const done=message=>({message,kind:'system',evidence:{state:'verified',method:'system-read-back'}});
  if(about==='unheard')return done(await unheard({host,run,signal,openPage,readUses}));
  if(about==='hot')return done(hotMessage(await host.call({action:'busy'},{signal})));
  if(about==='drain'){const [busy,status]=await Promise.all([host.call({action:'busy'},{signal}),host.call({action:'status'},{signal})]);return done(drainMessage(busy,status));}
  if(about==='full'){
    const quiet=p=>Promise.resolve(p).catch(error=>{if(signal?.aborted)throw error;return null;});
    const [space,bin,inside]=await Promise.all([disk(),quiet(host.call({action:'bin'},{signal})),downloads?quiet(require('./folder-size.cjs').folderSize(downloads,{deadline:Date.now()+2000})):null]);
    return done(fullMessage(space,{bin,downloads:inside}));
  }
  let status;try{status=JSON.parse(await run('WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',DEFENDER],{signal,timeout:15000}));}
  catch(error){if(signal?.aborted)throw error;throw Object.assign(new Error('Windows didn’t share its virus protection status. Say “Open Windows Security” to see it.'),{notStarted:true});}
  return done(safeMessage(status));
}
module.exports={ABOUT,parseWrong,validateWrong,describeWrong,runWrong,whoWorks,workLine,hotMessage,drainMessage,fullMessage,safeMessage,LABELS};
