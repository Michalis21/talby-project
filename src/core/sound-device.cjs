'use strict';
// "Switch to my headphones", "Play the sound through the TV", "What am I listening on?" (CAT-A393). Windows hides this
// behind two clicks and a list of driver names; Talby takes the word people use. Signature: it works inside a rule
// ("When I open Zoom, switch to my headset"), and "Undo that" goes back to the speakers from before.
const EAR='(?:head ?phones?|head ?set|ear ?phones?|ear ?buds?|air ?pods?(?: pro| max)?|ear ?pieces?|buds)',ROOM='(?:(?:laptop|pc|computer|desktop|external|built[- ]in|internal|bluetooth|usb) )?(?:loud ?)?speakers?|sound ?bar',SCREEN='(?:monitor|tv|telly|television|screen|display|hdmi)';
const KIND=`(?:(?:bluetooth|wireless|usb|wired) )?${EAR}|${ROOM}`,MY='(?:my |the )?',SOUND='(?:sound|audio|music|output|sound output|audio output|everything)';
const RX={
  sound:new RegExp(`^(?:switch|change|move|set|put|send|route|play) ${MY}${SOUND} (?:back )?(?:over )?(?:to|on|onto|through|from|via) ${MY}(.{2,60})$`),
  kind:new RegExp(`^(?:(?:switch|change|go) (?:back )?(?:over )?to|use|(?:play|put) (?:it|this|that) (?:on|through|from)) ${MY}(${KIND})(?: (?:instead|for (?:the )?(?:sound|audio)))?$`),
  other:/^(?:switch|change|swap|toggle) (?:my |the )?(?:speakers|sound output|audio output|output device|sound device|audio device)$|^use (?:the|my) other (?:speakers?|output)$/,
  ask:/^(?:what|which) (?:speakers?|headphones|sound device|audio device|output) (?:am i (?:using|on)|is (?:it|this|talby|windows|the (?:sound|music)) (?:using|on|playing (?:on|through|from))|is (?:on|active|selected))$|^(?:what|where) (?:am i listening (?:on|through)|is (?:the |my )?(?:sound|audio|music) (?:coming from|playing(?: from| on| through)?))$|^what(?:'s| is) my (?:sound|audio) (?:output|device)$/,
  mic:/^(?:is|did i (?:mute|leave)) (?:my |the )?(?:mic|microphone) (?:on|off|muted|on mute|unmuted|live|open)(?: (?:right )?now)?$|^am i (?:muted|on mute)(?: in windows)?$|^(?:what|which) (?:mic|microphone) (?:am i using|is (?:it|this|talby|windows) using|is on)$/
};
function parseSoundDevice(text){
  if(typeof text!=='string'||text.length>120)return null;
  const s=text.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').replace(/^(?:(?:can|could|would) you )?(?:please )?/,'').replace(/,? please$/,'');
  const set=device=>({type:'system',control:'sound-device',op:'set',device}),state=what=>({type:'system',control:'state',what});
  if(RX.ask.test(s))return state('speakers');
  if(RX.mic.test(s))return state('microphone');
  if(RX.other.test(s))return set('other');
  let m=RX.kind.exec(s);if(m)return set(m[1]);
  m=RX.sound.exec(s);
  // “Set the sound to 50%” is a level, and “play music on Spotify” is a player: a name counts only for “sound” and “audio”.
  if(!m||/\d+ ?%|^\d+$|percent|\b(?:max|min|maximum|minimum|full|half|loud|low|mute|zero|spotify|youtube|vlc|chrome|soundcloud|deezer|tidal|apple music)\b/.test(m[1]))return null;
  const plain=new RegExp(`^(?:${KIND}|(?:the |my )?${SCREEN})$`).test(m[1]);
  return plain||/^\S+ (?:my |the )?(?:sound|audio)/.test(s)&&!/^play/.test(s)?set(m[1]):null;
}
function validateSoundDevice(step){
  if(step.op!=='set'||typeof step.device!=='string'||step.device.trim().length<2||step.device.length>80||/[\u0000-\u001f]/.test(step.device)||Object.keys(step).some(k=>!['type','control','op','device'].includes(k)))throw new Error('Say which speakers or headphones.');
  return {type:'system',control:'sound-device',op:'set',device:step.device.trim()};
}
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const EARS=new RegExp(`\\b${EAR}\\b|wh-|wf-|buds`),SCREENS=/hdmi|display|monitor|nvidia|\btv\b|intel\(r\) display/;
const isEar=d=>d.form===3||d.form===5||EARS.test(fold(d.name)),isScreen=d=>!isEar(d)&&(d.form===9||SCREENS.test(fold(d.name)));
// The word people say → the devices it can mean, best first.
function findDevice(devices,said){
  const want=fold(said).trim(),exact=devices.filter(d=>fold(d.name)===want);if(exact.length)return exact;
  const words=want.split(/[^a-z0-9]+/).filter(w=>w.length>1&&!/^(?:my|the|speakers?|headphones?|headset|wireless|wired|laptop|pc|computer|built|in)$/.test(w));
  if(words.length){const named=devices.filter(d=>words.every(w=>fold(d.name).includes(w)));if(named.length)return named;}
  if(new RegExp(`${EAR}`).test(want))return devices.filter(isEar);
  if(new RegExp(`^(?:${SCREEN})$`).test(want))return devices.filter(isScreen);
  if(/speaker|sound ?bar/.test(want))return devices.filter(d=>!isEar(d)&&!isScreen(d));
  return [];
}
const list=names=>names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0];
async function runSoundDevice(action,{host,signal,openSettings}){
  const a=validateSoundDevice(action),answer=(message,state='unchanged',undo)=>({message,kind:'system',evidence:{state,method:state==='verified'?'system-read-back':state==='handoff'?'system-settings-uri':'local-state'},...(undo?{undo}:{})});
  let data;
  try{data=await host.call({action:'output'},{signal});}
  catch(error){if(signal?.aborted||!openSettings)throw error;await openSettings('ms-settings:sound');return answer('Opened Sound settings. Pick your speakers or headphones at the top.','handoff');}
  const devices=(Array.isArray(data?.devices)?data.devices:[]).filter(d=>d&&typeof d.id==='string'&&typeof d.name==='string'),now=devices.find(d=>d.current),names=devices.map(d=>d.name);
  if(!devices.length)return answer('Windows doesn’t see any speakers or headphones right now.');
  let found;
  if(a.device==='other'){
    const rest=devices.filter(d=>!d.current);
    if(!rest.length)return answer(`${names[0]} is the only one connected.`);
    if(rest.length>1)return answer(`Which one? I see ${list(rest.map(d=>d.name))}. Say “Switch the sound to ${rest[0].name}”.`);
    found=rest;
  }else found=findDevice(devices,a.device);
  if(!found.length){const ear=new RegExp(EAR).test(fold(a.device));return answer(`I don’t see ${ear?'any headphones':`“${a.device}”`} connected. ${names.length>1?`I see ${list(names)}.`:`Only ${names[0]} is.`}${ear?' If they’re Bluetooth, switch them on first and say it again.':''}`);}
  if(found.some(d=>d.current))return answer(`The sound already plays through ${now.name}.`);
  // Two headsets: taking a guess would send a private call to the wrong ears.
  if(found.length>1)return answer(`Which one? I see ${list(found.map(d=>d.name))}. Say “Switch the sound to ${found[0].name}”.`);
  const after=await host.call({action:'output',id:found[0].id},{signal}),set=after?.devices?.find(d=>d.current);
  if(after?.verified!==true||set?.id!==found[0].id)throw Object.assign(new Error('Windows did not confirm the change of speakers. Check the sound icon next to the clock.'),{mayHaveRun:true});
  return answer(`The sound now plays through ${set.name}.`,'verified',now&&now.name.length<=80?{type:'system',control:'sound-device',op:'set',device:now.name}:null);
}
async function readSoundDevice(what,{host,signal}){
  if(what==='microphone'){
    const mic=await host.call({action:'microphone'},{signal});
    if(!mic?.present)return 'Windows doesn’t see a microphone right now.';
    const name=mic.name||'Your microphone';
    // Windows can't know about the mute button inside Zoom or Teams, and thinking it can is how people get overheard.
    return typeof mic.muted!=='boolean'?`${name} is connected, but Windows didn’t say whether it is muted.`:mic.muted||mic.level===0?`${name} is muted in Windows, so no app can hear you.`:`${name} is on in Windows. A call app can still have its own mute button.`;
  }
  const {devices=[]}=await host.call({action:'output'},{signal})||{},now=devices.find(d=>d.current),rest=devices.filter(d=>!d.current).map(d=>d.name);
  if(!now)return 'Windows doesn’t see any speakers or headphones right now.';
  return `The sound plays through ${now.name}.${rest.length?` ${list(rest)} ${rest.length>1?'are':'is'} connected too.`:''}`;
}
const describeSoundDevice=a=>a.device==='other'?'Switch to the other speakers or headphones':`Play the sound through ${a.device}`;
// Are headphones or a headset connected? For the rule “When I unplug my headphones, pause the music”.
const hasEar=devices=>(Array.isArray(devices)?devices:[]).some(d=>d&&typeof d.name==='string'&&isEar(d));
module.exports={hasEar,parseSoundDevice,validateSoundDevice,runSoundDevice,readSoundDevice,describeSoundDevice,findDevice};
