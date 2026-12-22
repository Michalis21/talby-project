'use strict';
// "How long have I been working?", "Remind me to take a break every hour" (CAT-A398).
// A break reminder on a clock rings while you are at lunch. This one counts only the time you are really at the PC and
// starts again after a real break, so it speaks up when you need it. Five minutes without a key or the mouse is a break.
// Only "how long since the last key" is read from Windows, never which key. The count lives in memory and is gone when Talby closes.
const MIN=60000,BREAK_MS=5*MIN,GAP_MS=3*MIN,LEAST=15,MOST=240;
const NUMBERS={an:60,one:60,two:120,three:180,four:240,'half an':30,'one and a half':90,'an hour and a half':90};
const fold=v=>String(v||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/,END=/(?:,? (?:please|thanks|thank you))*[.!?]*$/;
const PC='(?:my |the |this )?(?:pc|computer|laptop|screen|desk)',DO='(?:working|sitting(?: here| down)?|at it|here|on|at)';
const REST='(?:take (?:a |some |regular |more )?(?:short |quick |little )?(?:breaks?|rest)|have a break|stretch(?: my legs)?|stand up|get up|move(?: around| a bit)?|walk(?: around)?|rest my eyes|look away(?: from (?:my |the )?screen)?|step away)';
const SPAN='(?:every|each|after(?: every)?|once (?:an|every)) ?(?:(hour and a half|one and a half hours|half an hour|half hour|hour)|(\\d{1,3}|two|three|four) (minutes?|mins?|hours?))(?: (?:i work|of work|i(?:\'m| am) (?:working|at (?:my|the) (?:pc|computer|desk))))?';
function minutes(m,at){
  const whole=m[at];if(whole)return /half/.test(whole)?(/^(?:hour|one)/.test(whole)?90:30):60;
  if(!m[at+1])return null;const n=NUMBERS[m[at+1]]?NUMBERS[m[at+1]]/60:+m[at+1];return Math.round(/^h/.test(m[at+2])?n*60:n);
}
function parseDeskTime(text){
  const s=fold(text).replace(LEAD,'').replace(END,'');if(!s||s.length>120)return null;
  if(new RegExp(`^how long have i been (?:${DO})(?: (?:at|on|in front of|using) ${PC})?(?: (?:for|now|today|so far|already))*$|^how long have i been (?:using|in front of|at|on) ${PC}(?: (?:today|now|for|so far))*$|^(?:what(?:'s| is) )?my screen ?time(?: today| so far)?$|^how (?:long|much time) (?:did i|have i) (?:spend|spent|work|worked)(?: (?:on|at|in front of) ${PC})?(?: today| so far)*$|^when (?:did i last (?:take|have) a break|was my last break)$|^(?:do i need|should i take|is it time for) a break(?: now| yet)?$`).test(s))return {type:'help',topic:'desk-time'};
  let m;
  if((m=new RegExp(`^(?:remind|tell|ask|get|nudge|make) me (?:to )?(${REST})(?:,? ${SPAN})?(?: (?:while|when) i(?:'m| am)? work(?:ing)?)?$`).exec(s))||(m=new RegExp(`^(?:make sure|see (?:to it )?that) (?:that )?i (${REST})(?:,? ${SPAN})?$`).exec(s))){
    const at=minutes(m,2)??60;
    // "Remind me to stretch every 2 hours" names a clock time, and those already ring by the clock.
    if(at%60===0&&(m[2]||m[3])&&!/breaks?$|rest$|^(?:rest|look)/.test(m[1])&&!/\b(?:i work|of work|working|i(?:'m| am) at)\b/.test(s))return null;
    // "Remind me to stretch" on its own is a reminder that still needs a time.
    if(!m[2]&&!m[3]&&!/breaks\b/.test(m[1])&&!/(?:^make sure|work(?:ing)?$)/.test(s))return null;
    if(at<LEAST||at>MOST)return {type:'clarify',message:`I can do that after ${LEAST} minutes to ${MOST/60} hours of work. Try “Remind me to take a break every hour”.`};
    return rule(at,/breaks?$|rest$/.test(m[1])?'take a break':m[1]);
  }
  if((m=/^(?:tell me|let me know|warn me|say something) (?:when|if|once) i(?:'ve| have)? (?:been )?(?:work(?:ing|ed)|sat|sitting|at (?:my |the )?(?:pc|computer|desk)|here)(?: here)? (?:for )?(?:more than |over |longer than )?(?:(an hour and a half|one and a half hours|half an hour|an hour)|(\d{1,3}|two|three|four) (minutes?|mins?|hours?))$/.exec(s))){
    const at=m[1]?/hour and a half|and a half/.test(m[1])?90:/^half/.test(m[1])?30:60:minutes(m,1);
    return at>=LEAST&&at<=MOST?rule(at,'take a break'):null;
  }
  return null;
}
const rule=(at,tell)=>({type:'help',topic:'rules',op:'add',rule:{on:'desk',at,tell,every:true}});

function span(ms){const n=Math.max(1,Math.round(ms/MIN)),h=Math.floor(n/60),m=n%60;return h?`${h===1?'an hour':h+' hours'}${m?` and ${m} minute${m>1?'s':''}`:''}`:`${n} minute${n>1?'s':''}`;}
const clock=ms=>{const d=new Date(ms);return `${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;};
class DeskTime{
  constructor({now=Date.now()}={}){this.watching=now;this.since=null;this.last=null;this.today=0;this.day=new Date(now).toDateString();this.breakAt=null;this.told=new Map();}
  // Called about once a minute. idle: milliseconds since the last key or mouse movement.
  look(idle,now=Date.now()){
    const day=new Date(now).toDateString();if(day!==this.day){this.day=day;this.today=0;this.watching=now;}
    // The PC slept: nobody was here.
    const slept=this.last!==null&&now-this.last>GAP_MS,step=this.last===null||slept?0:now-this.last;this.last=now;
    if(slept||idle>=BREAK_MS){if(this.since!==null){
      // The first quiet minutes were counted before they turned out to be a break.
      if(!slept)this.today=Math.max(0,this.today-Math.max(0,idle-step));
      this.breakAt=slept?now:now-idle;this.since=null;this.told.clear();}if(idle>=BREAK_MS)return;}
    if(this.since===null)this.since=now-(slept||step===0?0:Math.min(idle,step));
    this.today+=step;
  }
  away(now=Date.now()){if(this.since!==null){this.since=null;this.breakAt=now;this.told.clear();}this.last=null;}
  working(now=Date.now()){return this.since===null?0:now-this.since;}
  // A rule made after three hours of work starts with the next hour instead of going off at once.
  learn(rule,now=Date.now()){this.told.set(rule.id,Math.floor(this.working(now)/(rule.at*MIN)));}
  // Rules whose time has come: once per stretch of that length, not again until it has passed again.
  due(rules,now=Date.now()){
    const worked=this.working(now);
    return rules.filter(r=>{if(r.on!=='desk')return false;const n=Math.floor(worked/(r.at*MIN)),before=this.told.get(r.id)||0;if(n<=before)return false;this.told.set(r.id,n);return true;}).map(r=>({...r,worked}));
  }
  message(now=Date.now()){
    const worked=this.working(now),head=worked<2*MIN?'You just got here.':`You’ve been at it for ${span(worked)} without a break.`;
    const rest=this.breakAt?` Your last break started at ${clock(this.breakAt)}.`:'',total=this.today>worked+5*MIN?` Today it’s ${span(this.today)} at this PC, counting from ${clock(this.watching)}, when I started.`:worked>=2*MIN&&!this.breakAt?` I’ve been counting since ${clock(this.watching)}.`:'';
    return head+rest+total+(worked>=90*MIN?' A short walk would do you good.':worked>=2*MIN?' Say “Remind me to take a break every hour” and I’ll watch the time.':'');
  }
}
const breakMessage=r=>`You’ve been at it for ${span(r.worked??r.at*MIN)}. Time to ${r.tell}.`;
const addedMessage=r=>`I’ll tell you to ${r.tell} after every ${span(r.at*MIN).replace(/^an? /,'')} you really work. Five minutes away from the keyboard counts as a break, and I start counting again.`;
module.exports={addedMessage,parseDeskTime,DeskTime,breakMessage,span,BREAK_MS,LEAST,MOST};
