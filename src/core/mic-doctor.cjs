'use strict';
// N4 Mic doctor. Every connected microphone listens to the same spoken sentence at once
// (audio/mic_doctor.py) and Talby picks the one that hears the person most clearly over the room:
// the speech-to-noise ratio in dB. It switches only when the winner is clearly better (3 dB or
// more, about twice the signal power), so a near tie never changes a working setup.
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,"'").replace(/[?!.]+$/,'').replace(/\s+/g,' ').trim();
const MIC='(?:microphones?|mics?)';
const ASK=new RegExp(`^(?:find|pick|choose|use|switch to|select|get)(?: me)? (?:my |the )?(?:best|clearest) ${MIC}(?: for me)?$|^which (?:of my )?${MIC} (?:is|sounds|works) (?:the )?(?:best|clearest)$|^(?:compare|check|test) (?:all )?(?:my |the )?${MIC}$|^mic(?:rophone)? doctor$|^(?:why do you|why did you|why does talby) (?:keep )?mis(?:hear|heard|understand|understood)(?:ing)?(?: me)?$`);
function parseMicDoctor(text){return ASK.test(fold(text))?{type:'help',topic:'mic-doctor'}:null;}
const MARGIN_DB=3;
function friendly(name){
  const clean=String(name||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,80);
  const m=/^(?:microphone|headset microphone|microphone array|mic)\s*\((.+)\)$/i.exec(clean);
  return m?m[1].replace(/\)$/,'').trim()+(/headset/i.test(clean)?' headset':' microphone'):clean||'this microphone';
}
const rating=db=>db>=20?'clear':db>=12?'fair':'noisy';
// results: [{index,name,snr_db,voice,room,clipped}]; current: the saved microphone ('' = Windows default).
function verdict(results,{current='',defaultIndex=-1}={}){
  const list=(Array.isArray(results)?results:[]).filter(r=>Number.isInteger(r?.index)&&Number.isFinite(r?.snr_db)&&Number.isFinite(r?.voice));
  if(!list.length)return {switchTo:null,message:'I couldn’t open a microphone to compare. Check that Windows lets apps use the microphone (Settings → Privacy & security → Microphone), then say “Find my best microphone” again.'};
  const score=r=>r.snr_db-(r.clipped?6:0);
  const heard=list.filter(r=>r.voice>=.01&&r.snr_db>=10);
  if(!heard.length)return {switchTo:null,message:'I didn’t hear a sentence on any microphone. Say “Find my best microphone”, then speak one full sentence right away, at your normal volume.'};
  const best=[...heard].sort((a,b)=>score(b)-score(a))[0];
  const nowIndex=current!==''&&/^\d+$/.test(String(current))?Number(current):defaultIndex;
  const now=list.find(r=>r.index===nowIndex)||null;
  const clip=best.clipped?' It clipped a little when you spoke, so turn its input level down a notch in Windows Sound settings.':'';
  if(list.length===1)return {switchTo:null,message:`Only one microphone is connected: the ${friendly(best.name)}. It hears you ${Math.round(best.snr_db)} dB above the room, which is ${rating(best.snr_db)}.${best.snr_db<12?' A headset or moving closer would help.':''}${clip}`};
  if(!now||now.index===best.index||score(best)-score(now)<MARGIN_DB)return {switchTo:null,message:`Your ${friendly((now||best).name)} is already the clearest, ${Math.round((now||best).snr_db)} dB above the room (${rating((now||best).snr_db)}). Nothing changed.${now&&now.index===best.index?clip:''}`};
  const gain=Math.round(score(best)-score(now));
  return {switchTo:best.index,message:`Switched to the ${friendly(best.name)}: it hears you ${gain} dB more clearly than the ${friendly(now.name)} (${rating(best.snr_db)} instead of ${rating(now.snr_db)}). To go back, open Settings → Voice.${clip}`};
}
module.exports={parseMicDoctor,verdict,friendly,MARGIN_DB};
