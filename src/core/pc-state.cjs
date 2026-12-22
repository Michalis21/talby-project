'use strict';
// "Is Bluetooth on?", "What's the volume?", "Is dark mode on?", "What's my Wi-Fi called?" (CAT-A384): read from Windows
// and answered in a few words, never guessed by the AI. Signature: the answer stays in hand, so "turn it off" or
// "turn it down" right after it changes that same thing. Nothing here changes a setting or leaves the PC.
const WHAT=Object.freeze(['volume','brightness','dark-mode','night-light','wifi','bluetooth','wifi-name','speakers','microphone','camera-use','microphone-use','headphones','bluetooth-devices']);
const ON='(?:on|off|enabled|disabled|activated|active|turned on|turned off|switched on|switched off)(?: (?:right )?now| at the moment)?';
const state=(name)=>new RegExp(`^(?:is|did i (?:turn|leave|switch)|have i (?:got|left)) (?:${name}) ${ON}$|^(?:check|what(?:'s| is)) (?:${name}) (?:state|status)$|^(?:is )?(?:${name}) on or off$|^(?:${name}) status$`);
const ASKS=[
  // "Wi-Fi status" asks if the internet works, and pc-info.cjs tests that.
  [null,/^(?:(?:check|what(?:'s| is)) )?(?:wi-?fi|wireless) (?:state|status)$/],
  ['volume',/^(?:what(?:'s| is)|check|tell me|how (?:high|loud) is) (?:(?:sound|current|pc|computer|system) )?volume(?: level)?(?: (?:at|on|set to|set at))?(?: (?:right )?now)?$|^what volume (?:is (?:it|this|pc|computer)|am i)(?: (?:at|on|set to))?$|^how loud is (?:it|sound|pc|computer|laptop|music)$|^volume level$|^is (?:sound|audio|volume|pc|computer|laptop|it|everything) (?:on mute|muted|unmuted)(?: (?:right )?now)?$|^is (?:sound|audio|volume) (?:on|off|turned (?:on|off|up|down))$/],
  ['brightness',/^(?:what(?:'s| is)|check|tell me) (?:(?:screen|display|monitor|current)(?:'s)? )?brightness(?: level)?(?: (?:at|on|set to|set at))?(?: of screen)?(?: (?:right )?now)?$|^how bright is (?:screen|display|monitor|it)$|^brightness level$/],
  ['wifi-name',/^(?:what(?:'s| is)) (?:(?:name of )?(?:wi-?fi|wireless)(?: network)?(?: i(?:'m| am) (?:on|using|connected to))?(?: called| name)|name of (?:wi-?fi|wireless)(?: network)?|(?:wi-?fi|wireless) network(?: i(?:'m| am) (?:on|using|connected to))?|ssid)$|^(?:which|what) (?:wi-?fi|wireless|network)(?: network)? (?:am i|is (?:this|it|pc|computer|laptop)) (?:on|using|connected to)$|^how (?:good|strong) is (?:wi-?fi|(?:wi-?fi |wireless )?signal)$|^(?:check )?wi-?fi signal(?: strength)?$/],
  ['bluetooth',state('bluetooth')],['wifi',state('wi-?fi|wireless')],
  ['night-light',state('night ?light|blue light filter|night mode|night shift')],
  ['dark-mode',state('dark (?:mode|theme)|light (?:mode|theme)')],['dark-mode',/^am i (?:in|on|using) (?:dark|light) (?:mode|theme)$/]
];
// s: the folded request with "my/the/this" already removed (see system-controls.cjs).
function parsePcState(s){
  for(const [what,re] of ASKS)if(re.test(s))return what&&{type:'system',control:'state',what};
  return require('./who-listens.cjs').parseWhoListens(s)||require('./nearby-devices.cjs').parseNearby(s);
}

// What the last request was about, and the words that change it. Only the request just before counts, so an old
// question can never catch a later "turn it off".
const TURN=/^(?:(?:please|ok(?:ay)?|then|well|so|yes|and)[, ]+)*(?:turn|switch|put|flip) (?:it|that) (back )?(on|off)(?: again| (?:then|please|now))*$|^(?:(?:please|then|yes)[, ]+)*(enable|disable) (?:it|that)(?: (?:then|please|again))*$/i;
const MOVE=/^(?:(?:please|ok(?:ay)?|then|well|so|and)[, ]+)*(?:turn|bring|put) (?:it|that) (up|down)(?: (?:a (?:bit|little)|more|again|then|please))*$/i;
const SWITCHES=Object.freeze({bluetooth:'bluetooth-settings',wifi:'wifi-settings','wifi-name':'wifi-settings','dark-mode':'dark-mode'});
function subject(intent){
  if(intent?.type!=='system')return null;
  if(intent.control==='state')return intent.what;
  if(intent.state&&(intent.control==='bluetooth-settings'||intent.control==='wifi-settings'))return intent.control.slice(0,-9);
  if(intent.control==='dark-mode'||intent.control==='caps-lock')return intent.control;
  return /^brightness-/.test(intent.control)?'brightness':null;
}
function stateFollowup(text,previous,parse){
  const said=String(text||'').trim().replace(/[.!?]+$/,''),turn=TURN.exec(said),move=!turn&&MOVE.exec(said);
  if(!turn&&!move||!previous)return null;
  let about;try{about=subject(parse(previous));}catch{return null;}
  if(!about)return null;
  if(move)return about==='brightness'?{type:'system',control:'brightness-'+move[1].toLowerCase()}:null;
  const to=turn[2]?turn[2].toLowerCase():/^e/i.test(turn[3])?'on':'off';
  if(SWITCHES[about])return {type:'system',control:SWITCHES[about],state:to};
  if(about==='caps-lock')return {type:'system',control:'caps-lock',state:to};
  // No app may close another app's camera: Windows' own switch is one tap away.
  if(about==='camera-use'||about==='microphone-use'||about==='microphone')return {type:'system',control:'settings',page:about==='camera-use'?'camera':'microphone'};
  if(about==='night-light')return {type:'system',control:'nightlight-settings'};
  if(about==='volume')return {type:'system',control:to==='on'?'unmute':'mute'};
  return null;
}

const failed=message=>Object.assign(new Error(message),{notStarted:true});
const PERSONALIZE='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const NIGHT='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CloudStore\\Store\\DefaultAccount\\Current\\default$windows.data.bluelightreduction.bluelightreductionstate\\windows.data.bluelightreduction.bluelightreductionstate';
// Byte 18 of the stored switch is 15 (hex) when Night light is on and 13 when it is off. Anything else is "not known".
function nightLight(out){const hex=/REG_BINARY\s+([0-9A-F]+)/i.exec(out)?.[1]?.slice(36,38);return hex==='15'?true:hex==='13'?false:null;}
// Windows translates the labels but not "SSID"; "BSSID" is the router's own number and is never shown.
function wifiInfo(out){
  const name=/^\s*SSID\s*:\s*(\S.*?)\s*$/m.exec(out)?.[1]||null,signal=/:\s*(\d{1,3})\s?%/.exec(out)?.[1];
  return {name:name&&name.slice(0,64),signal:signal?Math.min(100,+signal):null};
}
const strength=n=>n>=75?'strong':n>=45?'fair':'weak';

async function runPcState(what,{host,readRadio,run,signal,mine,bootedAt}){
  const done=message=>({message,kind:'system',evidence:{state:'verified',method:'system-read-back'}});
  const tool=async(file,args,sorry)=>{try{return await run(file,args,{signal,timeout:4000});}catch(error){if(signal?.aborted)throw error;throw failed(sorry);}};
  if(what==='camera-use'||what==='microphone-use'){const w=require('./who-listens.cjs');return done(w.usesMessage(what,await w.readWhoUses(what,{run,signal,mine,bootedAt})));}
  if(what==='headphones'||what==='bluetooth-devices'){const said=await require('./nearby-devices.cjs').readNearby(what,{host,run,signal,isEar:d=>require('./sound-device.cjs').hasEar([d])});if(!said)throw failed('Windows didn’t share its list of Bluetooth devices. Say “Open Bluetooth settings” to see it.');return done(said);}
  if(what==='speakers'||what==='microphone')return done(await require('./sound-device.cjs').readSoundDevice(what,{host,signal}));
  if(what==='volume'||what==='brightness'){
    const data=await host.call({action:'status'},{signal});
    if(what==='brightness'){
      if(!Number.isInteger(data?.brightness))return done('This screen doesn’t tell Windows its brightness. An outside monitor usually has its own buttons for it.');
      return done(`The screen is at ${data.brightness}% brightness.`);
    }
    const volume=data?.volume;
    if(!Number.isInteger(volume?.level))return done('Windows doesn’t see any speakers or headphones right now.');
    return done(volume.muted?`The sound is muted. It’s set to ${volume.level}%.`:`The volume is at ${volume.level}%.`);
  }
  if(what==='dark-mode'){
    const light=/AppsUseLightTheme\s+REG_DWORD\s+0x(\d)/i.exec(await tool('reg.exe',['query',PERSONALIZE,'/v','AppsUseLightTheme'],'Windows didn’t say which theme it uses.'))?.[1];
    if(light===undefined)throw failed('Windows didn’t say which theme it uses.');
    return done(light==='0'?'Dark mode is on.':'Dark mode is off. Windows is using the light theme.');
  }
  if(what==='night-light'){
    const sorry='Windows didn’t say whether Night light is on. Say “Open night light settings” to see its switch.';
    const on=nightLight(await tool('reg.exe',['query',NIGHT,'/v','Data'],sorry));
    if(on===null)throw failed(sorry);
    return done(`Night light is ${on?'on':'off'}.`);
  }
  if(what==='wifi-name'){
    const wifi=wifiInfo(await tool('netsh.exe',['wlan','show','interfaces'],'Windows didn’t share the Wi-Fi name. The PC may have no Wi-Fi, or location is off for apps (Settings > Privacy & security > Location).'));
    return done(wifi.name?`You’re on “${wifi.name}”.${wifi.signal===null?'':` The signal is ${strength(wifi.signal)}, at ${wifi.signal}%.`}`:'You’re not on Wi-Fi right now.');
  }
  const name=what==='wifi'?'Wi-Fi':'Bluetooth';
  let radio;try{radio=await readRadio(what,{signal});}catch(error){if(signal?.aborted)throw error;throw failed(`Windows didn’t say whether ${name} is on.`);}
  if(!radio?.found)return done(`This PC has no ${name}, or its driver isn’t installed.`);
  if(!['On','Off','Disabled'].includes(radio.state))throw failed(`Windows didn’t say whether ${name} is on.`);
  return done(radio.state==='Disabled'?`${name} is off, and Windows is holding it off (airplane mode or a hardware switch).`:`${name} is ${radio.state.toLowerCase()}.`);
}
const LABELS=Object.freeze({'camera-use':'which app uses the camera','microphone-use':'which app uses the microphone',speakers:'which speakers are in use',microphone:'whether the microphone is muted',headphones:'whether your headphones are connected','bluetooth-devices':'what is connected over Bluetooth',volume:'the volume',brightness:'the screen brightness','dark-mode':'whether dark mode is on','night-light':'whether Night light is on',wifi:'whether Wi-Fi is on',bluetooth:'whether Bluetooth is on','wifi-name':'the name of your Wi-Fi'});
module.exports={WHAT,LABELS,parsePcState,stateFollowup,runPcState,nightLight,wifiInfo};
