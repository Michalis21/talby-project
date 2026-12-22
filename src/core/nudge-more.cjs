'use strict';
// "Louder", then "a bit more", "less", "too much" (CAT-A413): the same knob, without naming it again.
// Signature: it homes in. Each time you change direction the step halves, the way a hand settles on a knob,
// so "louder, louder, too much, a bit more" ends where you want it instead of jumping past it twice.
const SOFT='(?:(?:and|ok(?:ay)?|no|yes|now|please|still|just|hmm+|make it|go|turn it|talby)[, ]+)*';
const MORE=new RegExp(`^${SOFT}(?:(a (?:tiny |little |wee )?bit|a little|slightly|a touch|a tad|a lot|much|way|even|some|one|once)(?: bit)? )?(?:more|further|again more)(?: than that)?(?: please)?$|^${SOFT}(?:not enough|keep going|more more|more and more|once more)(?: please)?$`,'i');
const LESS=new RegExp(`^${SOFT}(?:(a (?:tiny |little |wee )?bit|a little|slightly|a touch|a tad|a lot|much|way|even|some)(?: bit)? )?(?:less|too much|too far)(?: than that)?(?: please)?$|^${SOFT}(?:that(?:'s| is|s) |it(?:'s| is|s) )(?:a (?:bit|little) )?(?:too much|too far)$|^${SOFT}(?:not (?:so|that) much|back a (?:bit|little))(?: please)?$`,'i');
const clean=text=>String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,:]? /i,'').replace(/[.!?,]+$/,'');
function nudge(text){
  const s=clean(text);if(s.length>40)return null;
  const more=MORE.exec(s),less=!more&&LESS.exec(s);if(!more&&!less)return null;
  return {way:more?1:-1,size:/\b(?:bit|little|slightly|touch|tad)\b/i.test(s)?.5:/\b(?:a lot|much more|way|much less)\b/i.test(s)?2:1};
}
const STEP=10,LEAST=2,MOST=30,FLIP={up:'down',down:'up'};
// recent: what the person said before, newest last. Walks back over the nudges to the request they belong to.
function parseNudge(text,recent,interpret){
  const last=nudge(text);if(!last||!recent?.length)return null;
  const steps=[last];let i=recent.length-1;
  for(;i>=0&&steps.length<12;i--){const n=nudge(recent[i]);if(!n)break;steps.unshift(n);}
  if(i<0)return null;
  let base;try{base=interpret(recent[i]);}catch{return null;}
  if(base?.type==='keys'){
    // Scrolling and zooming have no size to home in on: the same again, or one step back.
    if(base.scroll)return {...base,scroll:last.way>0?base.scroll:({up:'down',down:'up',left:'right',right:'left'})[base.scroll]||base.scroll,repeat:last.size<1||last.way<0?1:base.repeat};
    if(/^ctrl\+(?:plus|minus)$/.test(base.combo))return {type:'keys',combo:last.way>0?base.combo:base.combo==='ctrl+plus'?'ctrl+minus':'ctrl+plus',repeat:last.size>1?3:1};
    return null;
  }
  if(base?.type==='media'&&base.key==='seek'&&Number.isFinite(base.by))return {...base,by:Math.round(base.by*(last.way>0?1:-1)*(last.size<1||last.way<0?.5:last.size))};
  // “My mouse is too fast”, “a bit more” (CAT-A419): the same homing in, on a scale of 20.
  if(base?.type==='system'&&base.control==='tweak'&&base.name==='mouse-speed'&&base.delta){
    let step=Math.abs(base.delta),facing=1;for(const s of steps)if(s.way!==facing){step/=2;facing=s.way;}
    return {...base,delta:Math.sign(base.delta)*last.way*Math.min(5,Math.max(1,Math.round(step*last.size)))};
  }
  const m=base?.type==='system'&&/^(volume|brightness)-(up|down|set)$/.exec(base.control);if(!m)return null;
  // After "set the volume to 40", more is up.
  const way=m[2]==='down'?'down':'up';let step=Number.isInteger(base.step)?base.step:STEP,facing=1;
  for(const s of steps){if(s.way!==facing){step/=2;facing=s.way;}}
  const size=Math.round(Math.min(MOST,Math.max(LEAST,step*last.size)));
  return {type:'system',control:`${m[1]}-${last.way>0?way:FLIP[way]}`,step:size};
}
module.exports={nudge,parseNudge};
