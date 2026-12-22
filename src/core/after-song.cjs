'use strict';
// "Stop after this song", "Remind me to take the pizza out when the movie ends", "Turn the screen off after this video"
// (CAT-A443). Signature: time is measured in songs and films, in any player that shares its timeline with Windows.
// It follows what really happens: pause it, seek in it, change the speed, and the moment moves along. Skip to another
// song and Talby says it let go, instead of stopping the wrong one. Only the title and the place are read, never sound.
const {mayRunLater,plainWords}=require('./later.cjs');
const THING='(?:song|track|tune|episode|video|podcast|movie|film|show|chapter|album|clip|lecture|audiobook)';
const ENDS=`(?:when|once|after|as soon as|at the end of) (?:this|the|my|that) (?:current )?(${THING})(?: (?:ends?|is over|is done|is finished|finishes|has finished|has ended|stops?|gets? to the end))?|(?:when|once|after|as soon as) (?:this (?:one )?|it )(?:ends|is over|is done|finishes|is finished)|after this one`;
const LAST=new RegExp(`^(.{2,80}?),? (?:${ENDS})$`),FIRST=new RegExp(`^(?:${ENDS}),? (.{2,80})$`);
const STOP=/^(?:stop|pause|stop (?:the )?(?:music|playing|it|playback|spotify|youtube)|pause (?:the )?(?:music|it|playback|video|spotify|youtube)|turn (?:it|the music) off|turn off the music|stop playing(?: music)?|don't play (?:anything|any) more|don't autoplay|don't play the next (?:one|song|episode|video))$/;
const TELL=/^(?:tell|remind|let|ping|alert|notify) me(?: know)?(?: (?:to|that i (?:need|have) to|about) (.{2,70}))?$/;
const CANCEL=new RegExp(`^(?:don't|do not|never mind,? don't) (?:stop|pause)(?: it| the music| playing)? after (?:this|the) ${THING}$|^(?:let it|just) keep playing(?: after this ${THING})?$|^cancel (?:the )?(?:stop|pause) after (?:this|the) ${THING}$`);
// "When does this movie end?", "How much is left of this episode?", "How long is this video?"
const WHEN=new RegExp(`^(?:(?:when|what time|at what time) (?:does|will|is) (?:this|the|my) ${THING}(?: going to)? (?:end|finish|be over|over|done)|(?:how (?:much|long)(?: more| time)?(?: is| do i have)? (?:left|until the end|remaining|to go)|how much more)(?: (?:of|in|on|for) (?:this|the|my) ${THING})|how long (?:until|till|before) (?:this|the|my) ${THING} (?:ends?|finishes|is over|is done)|how (?:far (?:along|in)|far into) (?:am i|are we)(?: in(?:to)?)? (?:this|the) ${THING}|how long is (?:this|the) ${THING})$`);
const fold=t=>String(t||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:please|can you|could you|and) )*/i,'').replace(/[.!?]+$/,'').replace(/,? (?:please|thanks)$/i,'');
// interpret reads "turn the screen off" with the same words as always; only what may run with nobody there is accepted.
function parseAfter(text,interpret){
  if(typeof text!=='string'||text.length>180)return null;
  const s=fold(text).replace(/^set (?:a |the )?sleep timer|^sleep timer/i,'sleep timer'),low=s.toLowerCase();
  const nap=/^sleep timer(?: (?:for|of|in))? (.{3,30})$/.exec(low);if(nap)return interpret?interpret(`pause the music in ${nap[1]}`):null;
  if(WHEN.test(low))return {type:'help',topic:'after-song',op:'when',thing:new RegExp(THING).exec(low)[0]};
  if(CANCEL.test(low))return {type:'help',topic:'after-song',op:'cancel'};
  if(!/\b(?:when|once|after|as soon as|at the end of)\b/.test(low))return null;
  let m=LAST.exec(low),what,thing;
  if(m){what=s.slice(0,m[1].length);thing=m[2];}
  else if((m=FIRST.exec(low))){what=s.slice(s.length-m[2].length);thing=m[1];}
  else return null;
  // "Tell me when it's done" is about a download or a timer; "it" needs music words next to it.
  if(!thing&&!/\b(?:music|playing|song|video|play)\b/.test(low)&&!/after this one$/.test(low))return null;
  thing=thing||'one';const base={type:'help',topic:'after-song'},plain=what.toLowerCase();
  if(STOP.test(plain))return {...base,op:'pause',thing};
  const tell=TELL.exec(plain);if(tell)return {...base,op:'tell',thing,...(tell[1]?{about:what.slice(what.length-tell[1].length)}:{})};
  if(!interpret)return null;
  let action=null;try{action=interpret(plainWords(what));}catch{}
  return mayRunLater(action)?{...base,op:'run',thing,run:what.charAt(0).toUpperCase()+what.slice(1)}:null;
}
const clip=t=>{const s=String(t||'').replace(/[“”"\u0000-\u001f]/g,'').trim();return s.length>70?s.slice(0,67)+'…':s;};
const span=ms=>{const m=Math.round(ms/60000);if(ms<60000)return 'under a minute';if(m<60)return m===1?'1 minute':`${m} minutes`;const h=Math.floor(m/60),r=m%60;return `${h} hour${h===1?'':'s'}${r?` and ${r} minutes`:''}`;};
const EDGE=15000,SYNC=5000,LOOK=30000,EARLY=450,MAX=8*3600000;
// place()→{session:{app,status,title,artist},at,end}|null. pause(app)→bool. tell(message), run(words) act at the end.
class AfterSong{
  constructor({place,pause,tell,run,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){Object.assign(this,{place,pause,tell,run,now,setTimer,clearTimer});this.active=null;}
  stop(){const was=!!this.active;if(this.active)this.clearTimer(this.active.timer);this.active=null;return was;}
  async start(want){
    let p;try{p=await this.place();}catch{return 'I can’t see your music right now. Players that show up in Windows’ media controls work, such as Spotify and YouTube.';}
    if(!p?.session||p.session.status!=='Playing')return `Nothing is playing right now. Start the ${want.thing==='one'?'song':want.thing}, then ask me again.`;
    const name=clip(p.session.title)||`the ${want.thing==='one'?'song':want.thing}`;
    if(!(p.end>0))return `${p.session.title?`“${name}”`:'This player'} doesn’t say when it ends, so I can’t wait for that. Try “Pause the music in 20 minutes”.`;
    this.stop();const job=this.active={...want,app:p.session.app,title:p.session.title,name,since:this.now(),left:p.end-p.at};
    this.plan(job,p);
    const what={pause:'I’ll pause it when',tell:want.about?`I’ll remind you to ${want.about} when`:'I’ll tell you when',run:`${want.run}: I’ll do that when`}[want.op];
    return `${what} “${name}” ends, in ${span(job.left)}.`;
  }
  // The clock first: that is what decides if there is time for tea.
  async when(thing){
    let p;try{p=await this.place();}catch{p=null;}
    if(!p?.session)return 'Nothing is playing right now.';
    const name=clip(p.session.title)?`“${clip(p.session.title)}”`:`The ${thing}`;
    if(!(p.end>0))return `${name} doesn’t say how long it is. Live streams and some players keep that to themselves.`;
    const left=p.end-p.at,whole=p.end>=60000?` It’s ${span(p.end)} long.`:'';
    if(p.session.status!=='Playing')return `${name} is paused, with ${span(left)} left.${whole}`;
    return `${name} ends at ${require('./clock.cjs').clockTime(this.now()+left)}, in ${span(left)}.${whole}`;
  }
  plan(job,p){
    const playing=p?.session?.status==='Playing',left=job.left,lead=job.op==='pause'?EARLY:0;
    job.seenAt=this.now();
    // Close to the end the place is read once more, so a seek or a pause in between is never missed.
    const wait=!playing?LOOK/6:left<=SYNC+500?Math.max(0,left-lead):Math.min(LOOK,left-SYNC);
    job.final=playing&&left<=SYNC+500;job.timer=this.setTimer(()=>{this.look(job).catch(()=>{});},wait);job.timer?.unref?.();
  }
  async look(job){
    if(this.active!==job)return;
    if(job.final)return this.finish(job);
    if(this.now()-job.since>MAX){this.stop();return;}
    let p=null;try{p=await this.place(job.app);}catch{}
    if(this.active!==job)return;
    const expected=job.left-(this.now()-job.seenAt);
    if(!p?.session||p.session.title!==job.title){
      // Gone near its end: it ended. Gone long before: the person moved on, and nothing is stopped behind their back.
      if(expected<=EDGE)return this.finish(job);
      this.active=null;return this.tell(job.op==='tell'&&job.about?`“${job.name}” stopped before its end. You wanted a reminder: ${job.about}.`:`You moved on from “${job.name}”, so I let that go.`);
    }
    job.left=Math.max(0,p.end-p.at);this.plan(job,p);
  }
  async finish(job){
    this.active=null;
    if(job.op==='run'){this.run(job.run);return;}
    if(job.op==='tell'){this.tell(job.about?`“${job.name}” is over. You wanted a reminder: ${job.about}.`:`“${job.name}” is over.`);return;}
    let ok=false;try{ok=await this.pause(job.app);}catch{}
    this.tell(ok?`“${job.name}” is over, so I paused it there.`:`“${job.name}” is over, but the player didn’t take the pause. Say “Pause”.`);
  }
}
// The real players, through Windows' media sessions. The one that was playing is the one that is paused.
function windowsPlayer({mediaSession,APP_TARGETS}=require('./media-session.cjs')){
  const target=app=>app?Object.keys(APP_TARGETS).find(k=>new RegExp(APP_TARGETS[k],'i').test(app))||'':'';
  return {place:async app=>{const got=await mediaSession('place',{app:target(app)});return got.outcome==='place'?got:null;},
    pause:async app=>['paused','already-paused'].includes((await mediaSession('pause',{app:target(app)})).outcome)};
}
module.exports={parseAfter,AfterSong,windowsPlayer};
