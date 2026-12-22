'use strict';
// "Is anyone using my camera?", "What's listening to me?", "Tell me when an app uses my camera" (CAT-A397).
// Windows writes down which app opened the camera or the microphone, and when. Talby reads that note when asked and says
// it in one sentence. It counts itself honestly: with voice on, Talby is listening too, and says so. Nothing is stored or sent.
const {labelFor}=require('./window-control.cjs');
const STORE='Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\';
const KIND=Object.freeze({'camera-use':'webcam','microphone-use':'microphone'});
const CAM='(?:camera|webcam|web cam)',MIC='(?:microphone|mic)',NOW='(?: (?:right )?now| at the moment)?',ANY='(?:any ?one|any ?body|some ?one|some ?body|any ?thing|some ?thing|any app|some app|an app|any apps|apps|any programs?|a program|another app|other apps)';
const uses=(thing)=>`^(?:(?:is|are) ${ANY} (?:else )?(?:using|accessing|on|in|opening) ${thing}|(?:who|what|which|what app|which apps?|what apps|which programs?|what program)(?:'s| is| are| else is)? (?:currently )?(?:using|accessing|on|has|have access to) ${thing}|is ${thing} (?:being used|in use|recording)(?: by (?:${ANY}))?|(?:who|what|which app|what app) (?:last )?used ${thing}(?: last| recently| today)?|when was ${thing} (?:last )?used(?: last)?|did ${ANY} use ${thing}(?: today| recently)?|check who(?:'s| is) using ${thing})${NOW}$`;
const CAMERA=new RegExp(`${uses(CAM)}|^is ${CAM} (?:on|off|active|running|turned on|switched on)${NOW}$|^(?:is ${ANY} watching me|am i being (?:watched|filmed)|(?:who|what)(?:'s| is) watching me)(?: (?:through|on|with|from) ${CAM})?${NOW}$`);
const MICROPHONE=new RegExp(`${uses(MIC)}|^(?:is ${ANY} (?:else )?(?:listening(?: (?:in|to me|in on me))?|recording me|spying on me)|am i being (?:recorded|listened to|bugged)|(?:who|what|which app|what app)(?:'s| is) (?:listening(?: (?:in|to me))?|recording me))${NOW}$`);
// s: the folded request with "my/the/this" already removed (see system-controls.cjs).
const parseWhoListens=s=>CAMERA.test(s)?{type:'system',control:'state',what:'camera-use'}:MICROPHONE.test(s)?{type:'system',control:'state',what:'microphone-use'}:null;

const fileTime=hex=>{const n=BigInt(hex);return n===0n?0:Number(n/10000n)-11644473600000;};
// Store apps are noted by their package: "MSTeams_8wekyb3d8bbwe".
const PACKAGES=[[/^microsoft\.windowscamera_/i,'Camera'],[/^(?:msteams|microsoftteams)_/i,'Teams'],[/skype/i,'Skype'],[/whatsapp/i,'WhatsApp'],[/^microsoft\.windowssoundrecorder_/i,'Sound Recorder'],[/^microsoft\.549981c3f5f10_/i,'Cortana'],[/copilot/i,'Copilot'],[/^openai\.chatgpt/i,'ChatGPT']];
function nameOf(key){
  if(key.includes('#')){const file=key.split('#').at(-1).replace(/\.exe$/i,'');return labelFor(file.toLowerCase());}
  const known=PACKAGES.find(([re])=>re.test(key));if(known)return known[1];
  return key.replace(/_[a-z0-9]{8,}$/i,'').split('.').at(-1).replace(/([a-z])([A-Z])/g,'$1 $2').slice(0,40)||'An app';
}
// The text of "reg query … /s" → [{name, own, start, stop}], one line per app, the newest first. mine: Talby's own programs.
function readUses(out,{mine=[],bootedAt=0}={}){
  const own=new Set(mine.map(p=>String(p).replace(/[\\/]/g,'#').toLowerCase())),found=new Map();let key='',start=0,stop=null;
  const keep=()=>{
    if(key&&start>0&&stop!==null){
      const talby=own.has(key.toLowerCase()),name=talby?'Talby':nameOf(key),before=found.get(name);
      // An app that crashed never wrote its end. If that was before this PC started, it is certainly over.
      const use={name,own:talby,start,stop:stop===0?(start<bootedAt?start:0):stop};
      if(!before||!use.stop&&before.stop||!!use.stop===!!before.stop&&use.start>before.start)found.set(name,use);
    }
    start=0;stop=null;
  };
  for(const line of String(out).split(/\r?\n/)){
    if(/^HKEY_/.test(line)){keep();key=line.trim().split('\\').at(-1);continue;}
    const m=/^\s+LastUsedTime(Start|Stop)\s+REG_QWORD\s+(0x[0-9a-f]+)/i.exec(line);if(!m)continue;
    if(/start/i.test(m[1]))start=fileTime(m[2]);else stop=fileTime(m[2]);
  }
  keep();return [...found.values()].sort((a,b)=>b.start-a.start);
}
const list=names=>names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0];
const clock=ms=>{const d=new Date(ms);return `${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;};
function when(ms,now){
  const day=t=>new Date(t).toDateString();
  return day(ms)===day(now)?`today at ${clock(ms)}`:day(ms)===day(now-86400000)?`yesterday at ${clock(ms)}`:`on ${new Date(ms).toLocaleDateString('en-GB',{day:'numeric',month:'long',...(new Date(ms).getFullYear()===new Date(now).getFullYear()?{}:{year:'numeric'})})}`;
}
const BROWSERS=new Set(['Chrome','Edge','Microsoft Edge','Google Chrome','Firefox','Brave','Opera','Vivaldi','Mozilla Firefox']);
function usesMessage(what,all,now=Date.now()){
  const thing=what==='camera-use'?'camera':'microphone',others=all.filter(u=>!u.own),live=others.filter(u=>!u.stop),me=all.some(u=>u.own&&!u.stop),last=others.find(u=>u.stop);
  const past=last?` ${last.name} was the last${me&&!live.length?' other one':''}, ${when(last.start,now)}.`:'';
  if(live.length){
    return `${list(live.map((u,i)=>BROWSERS.has(u.name)?`${i?'a':'A'} page in ${u.name}`:u.name))} ${live.length>1?'are':'is'} using your ${thing} right now${live.length===1?`, since ${when(live[0].start,now).replace(/^today at /,'')}`:''}.${me?' I’m listening too, so I can hear you.':''} Say “Open ${thing} settings” to decide which apps may.`;
  }
  // Only what Windows noted is claimed.
  return me?`Only me, so I can hear you. Windows sees no other app using your ${thing}.${past}`:`No. Windows sees no app using your ${thing} right now.${past}`;
}
async function readWhoUses(what,{run,signal,mine=[],bootedAt=0}){
  const ask=root=>run('reg.exe',['query',`${root}\\${STORE}${KIND[what]}`,'/s'],{signal,timeout:4000});
  const [own,shared]=await Promise.allSettled([ask('HKCU'),ask('HKLM')]);signal?.throwIfAborted?.();
  // On an account where no app ever used it, the person's own note doesn't exist yet: reg.exe ends with 1. The PC's note
  // being there shows that this Windows does keep them.
  const none=own.status!=='fulfilled'&&own.reason?.code===1&&shared.status==='fulfilled';
  if(own.status!=='fulfilled'&&!none)throw Object.assign(new Error(`Windows didn’t say which apps use the ${what==='camera-use'?'camera':'microphone'}. Say “Open ${what==='camera-use'?'camera':'microphone'} settings” to see its own list.`),{notStarted:true});
  return readUses((none?'':own.value)+'\n'+(shared.status==='fulfilled'?shared.value:''),{mine,bootedAt});
}
// Which apps, Talby aside, have it open: for the rule "Tell me when an app uses my camera".
const liveNames=uses=>uses.filter(u=>!u.own&&!u.stop).map(u=>u.name);
module.exports={parseWhoListens,readUses,usesMessage,readWhoUses,liveNames,nameOf};
