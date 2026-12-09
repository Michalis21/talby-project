'use strict';
// One small animation clock per renderer. Pose channels blend continuously rather
// than queueing clips, so a new intention can interrupt the previous movement.
(() => {
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const instances=new Map();let frame=null,idleTimer=null,last=0,elapsed=0,userReduced=false;
  const calm=()=>userReduced||preference.matches;
  const TAU=Math.PI*2;
  const profiles={
    idle:{head:-1,lean:0,gazeY:0,bodyY:0,breath:.3},
    listening:{head:-7,lean:1.1,gazeY:-.35,bodyY:-.4,breath:.22},
    waiting:{head:-4,lean:.2,gazeY:-.2,bodyY:0,breath:.18},
    thinking:{head:-9,lean:-.45,gazeY:-.9,bodyY:0,breath:.18},
    executing:{head:2,lean:1.1,gazeY:-.1,bodyY:0,breath:0},
    success:{head:-3,lean:.2,gazeY:0,bodyY:0,breath:.24},
    error:{head:7,lean:-.8,gazeY:.6,bodyY:.3,breath:.16}
  };
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  // Breathing shares one wall clock with the window glow (glow.css, 6.2 s), so both rise together.
  const BREATH_MS=6200;
  // Seeded, so blinks vary like a person's (2.5–7 s apart, some double, slow when calm) yet tests
  // can replay them exactly. Variation is natural; reactions themselves are never random.
  function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  const CUE_MS={soft:1400,bright:900,wiggle:1100,hop:900,'eye-contact':650,anticipate:420,startle:700,nod:420,pride:800,puzzled:900,aha:700,wince:600,relief:1100,yawn:1500,stretch:1400,duck:1300,pet:700};
  const REST_MS=10*60*1000,STRETCH_MS=2*60*60*1000;
  // Context that changes how the turtle carries itself, all read on this PC: your tone choice, how the
  // last replies went, the clock, the battery, and how long since you last did anything.
  const mood={value:.5,tone:{pace:1,size:1},battery:null,lastSeen:performance.now(),started:performance.now(),stretched:false};
  const lateNight=(date=new Date())=>{const h=date.getHours();return h>=23||h<5;};
  const today=()=>new Date().toDateString();
  function once(key){try{if(localStorage.getItem(key)===today())return false;localStorage.setItem(key,today());}catch{}return true;}
  try{navigator.getBattery?.().then(b=>{const read=()=>{mood.battery=b.charging?null:b.level;};read();b.addEventListener('levelchange',read);b.addEventListener('chargingchange',read);}).catch(()=>{});}catch{}
  // zeta below 1 lets a big move overshoot a hair and settle (follow-through, Disney's
  // eighth principle); 1 is the old critically damped spring.
  function spring(value,target,dt,frequency=18,zeta=1){
    const steps=Math.max(1,Math.ceil(dt*120)),step=dt/steps;
    for(let i=0;i<steps;i++){const acceleration=frequency*frequency*(target-value.x)-2*zeta*frequency*value.v;value.v+=acceleration*step;value.x+=value.v*step;}
    return value.x;
  }
  function nextFrame(now){
    const visible=[...instances.values()].filter(instance=>instance.visible);
    if(visible.some(instance=>instance.needsFrame(now))){frame=requestAnimationFrame(tick);return;}
    last=0;
    const blink=Math.min(...visible.filter(instance=>!instance.quiet).map(instance=>instance.nextEventAt()));
    if(Number.isFinite(blink))idleTimer=setTimeout(()=>{idleTimer=null;schedule();},Math.max(1,blink-now));
  }
  function schedule(){
    if(calm()||document.hidden||frame!==null)return;
    clearTimeout(idleTimer);idleTimer=null;
    nextFrame(performance.now());
  }
  function stop(){
    if(frame!==null)cancelAnimationFrame(frame);
    clearTimeout(idleTimer);idleTimer=null;frame=null;last=0;
  }
  function tick(now){
    frame=null;if(calm()){instances.forEach(i=>i.el.classList.remove('motion-ready'));return;}if(document.hidden)return;
    const actualDt=last?(now-last)/1000:1/60;const dt=Math.min(actualDt,.05);last=now;elapsed+=dt;
    for(const instance of instances.values())if(instance.visible&&instance.needsFrame(now))instance.render(now,dt,actualDt);
    nextFrame(now);
  }
  class TurtleMotion {
    constructor(el){
      this.el=el;this.stage=el.closest('.companion-area,.pill-mascot-button,.mic-button')||el;
      this.state=el.dataset.state||'idle';this.action=el.dataset.action||'idle';this.visible=true;this.audio=0;this.level=0;this.quiet=el.dataset.quiet==='true';this.wakeUntil=performance.now()+1100;this.styles=Object.create(null);
      this.pointer={x:0,y:0,inside:false};this.lastReaction=performance.now();this.reaction='arrival';this.random=rng(0x7a1b);this.blinkAt=performance.now()+3600;this.blinkStart=-1;this.blinkMs=145;this.doubleBlink=false;this.cue='';this.cueAt=-1e9;this.question=0;this.glanceAt=Infinity;this.glance=-1;this.phase=0;this.sample=[];this.debug=location.search.includes('motion-debug=1');
      this.pose=Object.fromEntries(['head','headX','headY','lean','bodyY','bodyScale','gazeX','gazeY','front','back','far','shell'].map(name=>[name,{x:name==='bodyScale'?1:0,v:0}]));
      this.onMove=event=>{if(event.pointerType==='touch')return;const rect=this.stage.getBoundingClientRect();mood.lastSeen=performance.now();this.pointer={inside:true,x:clamp((event.clientX-(rect.left+rect.width/2))/(rect.width/2),-1,1),y:clamp((event.clientY-(rect.top+rect.height/2))/(rect.height/2),-1,1)};this.settled=false;this.wakeUntil=performance.now()+550;schedule();};
      this.onLeave=()=>{this.settled=false;this.pointer.inside=false;this.pointer.x=0;this.pointer.y=0;this.wakeUntil=performance.now()+750;schedule();};
      this.taps=[];this.onPress=()=>this.tap();this.onFocus=()=>this.react('attention');
      this.onKey=event=>{if((event.key==='Enter'||event.key===' ')&&event.target===el){event.preventDefault();this.react('greeting');}};el.addEventListener('keydown',this.onKey);
      this.stage.addEventListener('pointermove',this.onMove,{passive:true});this.stage.addEventListener('pointerleave',this.onLeave,{passive:true});this.stage.addEventListener('click',this.onPress);this.stage.addEventListener('focusin',this.onFocus);
      this.observer=new MutationObserver(()=>{const next=el.dataset.state||'idle',action=el.dataset.action||'idle';if(next!==this.state||action!==this.action){this.state=next;this.action=action;this.react(next);if(next==='thinking'){this.glance=-1;this.glanceAt=performance.now()+260;}else this.glanceAt=Infinity;if(next!=='listening')this.question=0;}});this.observer.observe(el,{attributes:true,attributeFilter:['data-state','data-action']});
      // A turtle with no size (hidden in the calm layout) counts as not visible: zero-area boxes still
      // report isIntersecting, and animating one only costs style work nobody sees.
      // A ResizeObserver catches a turtle that gains its size later, which crosses no intersection threshold.
      this.onScreen=false;this.sized=false;const update=()=>{const was=this.visible;this.visible=this.onScreen&&this.sized;if(this.visible&&!was)schedule();};
      this.intersection=new IntersectionObserver(entries=>{this.onScreen=entries.at(-1).isIntersecting;update();},{threshold:.05});this.intersection.observe(el);
      this.resize=new ResizeObserver(entries=>{const box=entries.at(-1).contentRect;this.sized=box.width>0&&box.height>0;update();});this.resize.observe(el);
      if(!calm())el.classList.add('motion-ready');
    }
    needsFrame(now){return this.blinkStart>=0||now<this.wakeUntil&&!this.settled||!this.quiet&&now>=this.nextEventAt();}
    // Tap to pet: a happy squint. Three quick taps and it ducks into its shell, then peeks out.
    tap(){const now=performance.now();this.taps=this.taps.filter(t=>now-t<1200);this.taps.push(now);if(this.taps.length>=3){this.taps=[];this.play('duck');}else{this.react('greeting');this.play('pet');}}
    nextEventAt(){return Math.min(this.blinkAt,this.state==='thinking'?this.glanceAt:Infinity);}
    // A cue is a short gesture on top of the pose; a newer cue replaces an older one at once.
    play(cue){if(!CUE_MS[cue])return;mood.lastSeen=performance.now();this.settled=false;this.cue=cue;this.cueAt=performance.now();this.wakeUntil=Math.max(this.wakeUntil,this.cueAt+CUE_MS[cue]+700);if(cue==='eye-contact'||cue==='startle')this.blinkAt=Math.max(this.blinkAt,this.cueAt+900);schedule();}
    listen(question){const next=question&&this.state==='listening'?1:0;if(next!==this.question){this.question=next;this.settled=false;this.wakeUntil=Math.max(this.wakeUntil,performance.now()+700);schedule();}}
    nextBlink(now){
      // People blink about 17 times a minute at rest and far less while concentrating, like reading
      // (Bentivoglio et al., 1997), so thinking stretches the gap.
      const r=this.random(),calmState=this.state==='idle'||this.state==='waiting',late=lateNight();
      // Quiet moments only: a yawn once a late night, a stretch once after two hours together.
      if(calmState&&!this.quiet&&now-this.cueAt>4000){
        if(late&&once('talby-yawned'))this.play('yawn');
        else if(!mood.stretched&&now-mood.started>STRETCH_MS){mood.stretched=true;this.play('stretch');}
      }
      this.doubleBlink=!this.doubleBlink&&r<.18;
      const drowsy=late||mood.battery!==null&&mood.battery<.15||now-mood.lastSeen>REST_MS;
      this.blinkMs=drowsy?240:calmState&&r>.82?230:145;
      this.blinkAt=now+(this.doubleBlink?260:2500+this.random()*4500+(this.state==='thinking'?1400:0)+(drowsy?1500:0));
    }
    react(kind){this.settled=false;this.reaction=kind;this.lastReaction=performance.now();this.wakeUntil=this.lastReaction+1100;if(['success','greeting','attention'].includes(kind)){this.blinkAt=this.lastReaction+120;}schedule();}
    input(level){
      const next=this.state==='listening'?clamp(Number(level)||0,0,1):0;
      if(next===this.audio)return;
      if(Math.abs(next-this.audio)>.015){mood.lastSeen=performance.now();this.settled=false;this.wakeUntil=performance.now()+650;}
      this.audio=next;schedule();
    }
    write(name,value,unit=''){
      // Two decimals is a hundredth of a pixel or degree: invisible, and it skips needless style work.
      const formatted=value.toFixed(unit?2:3)+unit;
      if(this.styles[name]!==formatted){this.styles[name]=formatted;this.el.style.setProperty('--t-'+name,formatted);}
    }
    render(now,dt,actualDt){
      const profile=profiles[this.state]||profiles.idle;
      const age=(now-this.lastReaction)/1000;
      // One finite response envelope. Retargeting never queues an old gesture.
      const impulse=Math.sin(Math.min(age/.48,1)*Math.PI)*Math.exp(-age*2.3);
      const greeting=this.reaction==='greeting'?Math.sin(age*TAU*2.1)*Math.exp(-age*5):0;
      const success=this.state==='success'?Math.sin(Math.min(age/.6,1)*Math.PI)*Math.exp(-age*2):0;
      const voice=this.state==='listening'?(this.level+=(this.audio-this.level)*Math.min(1,dt*16)):this.level*=Math.max(0,1-dt*12);
      this.phase+=dt*(this.state==='executing'?2.7:1/6.2);
      const gait=this.state==='executing'?Math.sin(this.phase*TAU)*Math.max(0,1-age/.9):0;
      const breath=this.quiet||this.state==='executing'?0:Math.sin(now/BREATH_MS*TAU)*profile.breath;
      // Cues: one finite envelope each, shaped like the gesture a person would make.
      const cueAge=(now-this.cueAt)/1000,cueT=this.cue?cueAge/((CUE_MS[this.cue]||1)/1000):1,on=cue=>this.cue===cue&&cueT<1;
      const bump=t=>Math.sin(clamp(t,0,1)*Math.PI);
      const contact=on('eye-contact')?bump(cueT):0;
      // Anticipation: a small lean back and crouch for the first third, then the forward lean takes over.
      const windup=on('anticipate')?bump(cueT*3):0;
      const startle=on('startle')?Math.exp(-cueAge*7)*bump(Math.min(1,cueAge/.08)):0;
      const nod=on('nod')?bump(cueT):0;
      const size=mood.tone.size,pride=on('pride')?bump(cueT)*size:0;
      const puzzled=on('puzzled')?bump(cueT)*size:0,aha=on('aha')?bump(Math.min(1,cueT*1.4))*size:0,wince=on('wince')?bump(cueT)*size:0;
      const soft=on('soft')?bump(cueT):0,bright=on('bright')?bump(cueT)*size:0,wiggle=on('wiggle')?Math.sin(cueT*TAU*3)*bump(cueT):0,hop=on('hop')?Math.abs(Math.sin(cueT*TAU))*bump(cueT):0;
      const mouthT=this.mouthAt?(now-this.mouthAt)/(this.mouthMs||1):1,mouth=mouthT<1?(this.mouthAmp||0)*bump(mouthT):0;
      const relief=on('relief')?bump(cueT):0,yawn=on('yawn')?bump(cueT):0,stretch=on('stretch')?bump(cueT):0,pet=on('pet')?bump(cueT):0;
      // Duck: the head pulls into the shell, waits, then peeks back out.
      const duck=on('duck')?(cueT<.25?cueT/.25:cueT<.7?1:1-(cueT-.7)/.3):0;
      // Brighter after a run of good results, a touch lower after failures; never sad.
      const lift=(mood.value-.5)*.6;
      // While thinking the eyes drift up and aside, the way people look away to recall (Glenberg et al., 1998).
      if(this.state==='thinking'&&now>=this.glanceAt){this.glance=-this.glance;this.glanceAt=now+1700+this.random()*900;this.wakeUntil=Math.max(this.wakeUntil,now+700);}
      const gazeX=this.pointer.inside&&!contact?this.pointer.x*1.8:this.state==='thinking'?this.glance*1.1:0;
      const gazeY=this.pointer.inside&&!contact?this.pointer.y*1.15:profile.gazeY-pride*.35-puzzled*.5;
      const tilt=this.state==='listening'?this.question:0;
      const typing=this.reaction==='typing'?Math.exp(-age*5):0;
      const actionTilt=this.action==='timer'?1.5:this.action==='file'?-1.5:this.action==='website'?.8:0;
      const targets={head:profile.head+this.pointer.x*3.5+greeting*5-impulse*2+voice*2.8+actionTilt*impulse-tilt*5+nod*3.2-pride*4+startle*3+puzzled*6-aha*4+wince*4-yawn*6-stretch*3-pet*3+soft*4-bright*3,
        headX:this.pointer.x*1.25+profile.lean+tilt*.4-windup*.9-startle*1.2+puzzled*.3-wince*.8+stretch*2.5-duck*4,headY:breath*.35-voice*.7-typing*.6+nod*1.4-pride*.8-contact*.4-aha*.6+relief*.8+duck*1.2,
        lean:profile.lean+this.pointer.x*.55+gait*.6-windup*1.8-startle*1.4+wiggle*3,bodyY:-hop*4-bright*1+profile.bodyY+breath-Math.abs(gait)*1.35-success*3.4+windup*.9-startle*2.2-pride*1.2-aha*1.5+relief*1.2-lift,
        bodyScale:1+voice*.012+success*.012-relief*.01+yawn*.012+stretch*.02,gazeX,gazeY:gazeY+typing*.7,front:gait*3.4,back:-gait*3,far:-gait*1.6,shell:voice*.9+success*.8};
      // Settled: every channel has arrived and its target has stopped moving (breathing aside),
      // so the clock can sleep until the next blink or cue instead of drawing identical frames.
      let settled=age>.25&&now-this.cueAt>(CUE_MS[this.cue]||0)&&mouthT>=1;const prior=this.targets||targets;this.targets=targets;
      for(const [name,target] of Object.entries(targets)){const p=this.pose[name];if(Math.abs(target-prior[name])>.01||Math.abs(target-p.x)>.02||Math.abs(p.v)>.05)settled=false;}
      this.settled=settled;
      for(const [name,target] of Object.entries(targets)){const value=spring(this.pose[name],target,dt,(name.startsWith('gaze')?26:name==='bodyY'?15:19)*mood.tone.pace,name==='head'||name==='lean'||name==='bodyY'?.72:1);this.write(name,value,['head','lean'].includes(name)?'deg':['headX','headY','bodyY','gazeX','gazeY','front','back','far'].includes(name)?'px':'');}
      if((!this.quiet||age<1.1)&&now>=this.blinkAt&&this.blinkStart<0){this.blinkStart=now;this.blinkLength=this.blinkMs;this.nextBlink(now);}
      // Resting eyes: a little heavier late at night, on a low battery, or after ten quiet minutes.
      const heavy=lateNight()||mood.battery!==null&&mood.battery<.15?.9:1,resting=now-mood.lastSeen>REST_MS&&this.state==='idle'?.78:1;
      let open=Math.min(heavy,resting)*(1+contact*.08+startle*.12+aha*.15)*(1-wince*.45-relief*.4-yawn*.85-pet*.55-soft*.3-(duck>.5?.9:duck*1.8*.9));if(this.blinkStart>=0){const t=(now-this.blinkStart)/this.blinkLength;if(t>=1)this.blinkStart=-1;else open=Math.min(heavy,resting)*(1-Math.sin(t*Math.PI)*.97);}
      this.write('eyeOpen',open);this.write('mouth',mouth);this.write('attention',this.state==='listening'?.55+voice*.45:.3);this.write('spark',success);this.write('greet',greeting,'deg');
      if(this.debug){this.sample.push(actualDt*1000);if(this.sample.length===240){const mean=this.sample.reduce((a,b)=>a+b,0)/this.sample.length;console.info('[Talby motion sample]',JSON.stringify({frames:240,meanFrameMs:+mean.toFixed(2),estimatedFps:+(1000/mean).toFixed(1),maxFrameMs:+Math.max(...this.sample).toFixed(2),note:'One visible browser sample; not a device-wide performance guarantee.'}));this.debug=false;}}
    }
    destroy(){this.observer.disconnect();this.intersection.disconnect();this.resize.disconnect();this.el.removeEventListener('keydown',this.onKey);this.stage.removeEventListener('pointermove',this.onMove);this.stage.removeEventListener('pointerleave',this.onLeave);this.stage.removeEventListener('click',this.onPress);this.stage.removeEventListener('focusin',this.onFocus);this.el.classList.remove('motion-ready');}
  }
  let seen=null;
  // Talby's state goes in; only real changes come out as cues (src/ui/mascot-cues.js).
  function observe(state,visual){
    const Cues=window.TalbyCues;if(!Cues)return [];
    const next=Cues.summary(state,visual),cues=Cues.derive(seen,next);seen=next;
    mood.value=next.mood;mood.tone=next.tone;if(next.visual!=='idle')mood.lastSeen=performance.now();
    instances.forEach(i=>i.listen(next.question));
    if(calm())return cues;
    setProp(next.prop);
    for(const cue of cues){if(cue==='ripple'){ripple();const surprise=milestone();if(surprise)instances.forEach(i=>i.play(surprise));}else instances.forEach(i=>i.play(cue));}
    return cues;
  }
  function setProp(prop){instances.forEach(i=>{if((i.el.dataset.prop||'')!==prop){if(prop)i.el.dataset.prop=prop;else delete i.el.dataset.prop;}});}
  // Rare surprises, earned rather than random: the 10th, 25th, 50th and 100th finished reply of a day.
  function milestone(){
    let n=1;try{const key='talby-replies',saved=JSON.parse(localStorage.getItem(key)||'{}');n=saved.day===today()?saved.n+1:1;localStorage.setItem(key,JSON.stringify({day:today(),n}));}catch{}
    return {10:'wiggle',25:'hop',50:'wiggle',100:'hop'}[n]||'';
  }
  // Lip-sync: each spoken word opens the mouth, sized by the word, then closes over its length.
  function speak(word){
    if(calm())return;const now=performance.now(),len=String(word||'').replace(/[^\p{L}\p{N}]/gu,'').length;
    instances.forEach(i=>{if(i.quiet)return;i.mouthAt=now;i.mouthAmp=len?clamp(.45+len*.07,.45,1):0;i.mouthMs=clamp(70*len,140,520);i.wakeUntil=Math.max(i.wakeUntil,now+i.mouthMs+120);i.settled=false;});schedule();
  }
  // A soft ring spreads through the glow behind the conversation when a result lands.
  function ripple(){
    const glow=document.querySelector('.conversation > .talby-glow');if(!glow||document.hidden)return;
    glow.removeAttribute('data-ripple');void glow.offsetWidth;glow.setAttribute('data-ripple','');
    clearTimeout(ripple.timer);ripple.timer=setTimeout(()=>glow.removeAttribute('data-ripple'),1300);
  }
  const api={observe,speak,cue(kind,el){if(calm())return;(el?[instances.get(el)]:[...instances.values()]).forEach(i=>i?.play(kind));},mount(root=document){root.querySelectorAll('[data-reactive]').forEach(el=>{if(!instances.has(el))instances.set(el,new TurtleMotion(el));});document.querySelectorAll('.talby-glow').forEach(glow=>glow.style.setProperty('--breath-delay',-(performance.now()%BREATH_MS).toFixed(0)+'ms'));schedule();},input(level){instances.forEach(i=>i.input(level));},react(kind){instances.forEach(i=>i.react(kind));},setReduced(value){if(userReduced!==value){userReduced=value;reduced();}}};
  window.TalbyMotion=api;api.mount();
  // The seasonal shell (an opt-in in Display & accessibility) shows snow from December to February.
  {const m=new Date().getMonth();document.documentElement.dataset.season=m===11||m<2?'winter':'';}
  // The first time Talby opens each day, the turtle says hello once (the welcome line greets you by name).
  if(!calm()&&once('talby-greeted'))setTimeout(()=>api.react('greeting'),600);
  const visibility=()=>{if(document.hidden)stop();else schedule();};document.addEventListener('visibilitychange',visibility);
  const reduced=()=>{if(calm()){stop();instances.forEach(i=>i.el.classList.remove('motion-ready'));}else{instances.forEach(i=>i.el.classList.add('motion-ready'));schedule();}};preference.addEventListener('change',reduced);reduced();
  document.addEventListener('input',event=>{mood.lastSeen=performance.now();if(event.target.id==='command'||event.target.id==='pill-command')api.react('typing');},{passive:true});
  addEventListener('pagehide',()=>{stop();instances.forEach(i=>i.destroy());instances.clear();preference.removeEventListener('change',reduced);document.removeEventListener('visibilitychange',visibility);},{once:true});
})();
