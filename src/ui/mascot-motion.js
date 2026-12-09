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
  function spring(value,target,dt,frequency=18){
    const steps=Math.max(1,Math.ceil(dt*120)),step=dt/steps;
    for(let i=0;i<steps;i++){const acceleration=frequency*frequency*(target-value.x)-2*frequency*value.v;value.v+=acceleration*step;value.x+=value.v*step;}
    return value.x;
  }
  function nextFrame(now){
    const visible=[...instances.values()].filter(instance=>instance.visible);
    if(visible.some(instance=>instance.needsFrame(now))){frame=requestAnimationFrame(tick);return;}
    last=0;
    const blink=Math.min(...visible.filter(instance=>!instance.quiet).map(instance=>instance.blinkAt));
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
      this.pointer={x:0,y:0,inside:false};this.lastReaction=performance.now();this.reaction='arrival';this.blinkAt=performance.now()+3600;this.blinkStart=-1;this.phase=0;this.sample=[];this.debug=location.search.includes('motion-debug=1');
      this.pose=Object.fromEntries(['head','headX','headY','lean','bodyY','bodyScale','gazeX','gazeY','front','back','far','shell'].map(name=>[name,{x:name==='bodyScale'?1:0,v:0}]));
      this.onMove=event=>{if(event.pointerType==='touch')return;const rect=this.stage.getBoundingClientRect();this.pointer={inside:true,x:clamp((event.clientX-(rect.left+rect.width/2))/(rect.width/2),-1,1),y:clamp((event.clientY-(rect.top+rect.height/2))/(rect.height/2),-1,1)};this.wakeUntil=performance.now()+550;schedule();};
      this.onLeave=()=>{this.pointer.inside=false;this.pointer.x=0;this.pointer.y=0;this.wakeUntil=performance.now()+750;schedule();};
      this.onPress=()=>this.react('greeting');this.onFocus=()=>this.react('attention');
      this.onKey=event=>{if((event.key==='Enter'||event.key===' ')&&event.target===el){event.preventDefault();this.react('greeting');}};el.addEventListener('keydown',this.onKey);
      this.stage.addEventListener('pointermove',this.onMove,{passive:true});this.stage.addEventListener('pointerleave',this.onLeave,{passive:true});this.stage.addEventListener('click',this.onPress);this.stage.addEventListener('focusin',this.onFocus);
      this.observer=new MutationObserver(()=>{const next=el.dataset.state||'idle',action=el.dataset.action||'idle';if(next!==this.state||action!==this.action){this.state=next;this.action=action;this.react(next);}});this.observer.observe(el,{attributes:true,attributeFilter:['data-state','data-action']});
      this.intersection=new IntersectionObserver(entries=>{this.visible=entries[0].isIntersecting;if(this.visible)schedule();},{threshold:.05});this.intersection.observe(el);
      if(!calm())el.classList.add('motion-ready');
    }
    needsFrame(now){return this.blinkStart>=0||now<this.wakeUntil||!this.quiet&&now>=this.blinkAt;}
    react(kind){this.reaction=kind;this.lastReaction=performance.now();this.wakeUntil=this.lastReaction+1100;if(['success','greeting','attention'].includes(kind)){this.blinkAt=this.lastReaction+120;}schedule();}
    input(level){
      const next=this.state==='listening'?clamp(Number(level)||0,0,1):0;
      if(next===this.audio)return;
      if(Math.abs(next-this.audio)>.015)this.wakeUntil=performance.now()+650;
      this.audio=next;schedule();
    }
    write(name,value,unit=''){
      const formatted=value.toFixed(3)+unit;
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
      const breath=this.quiet||this.state==='executing'?0:Math.sin(elapsed*TAU/6.2)*profile.breath;
      const gazeX=this.pointer.inside?this.pointer.x*1.8:this.state==='thinking'?-1.1:0;
      const gazeY=this.pointer.inside?this.pointer.y*1.15:profile.gazeY;
      const typing=this.reaction==='typing'?Math.exp(-age*5):0;
      const actionTilt=this.action==='timer'?1.5:this.action==='file'?-1.5:this.action==='website'?.8:0;
      const targets={head:profile.head+this.pointer.x*3.5+greeting*5-impulse*2+voice*2.8+actionTilt*impulse,
        headX:this.pointer.x*1.25+profile.lean,headY:breath*.35-voice*.7-typing*.6,
        lean:profile.lean+this.pointer.x*.55+gait*.6,bodyY:profile.bodyY+breath-Math.abs(gait)*1.35-success*3.4,
        bodyScale:1+voice*.007+success*.012,gazeX,gazeY:gazeY+typing*.7,front:gait*3.4,back:-gait*3,far:-gait*1.6,shell:voice*.7+success*.8};
      for(const [name,target] of Object.entries(targets)){const value=spring(this.pose[name],target,dt,name.startsWith('gaze')?26:name==='bodyY'?15:19);this.write(name,value,['head','lean'].includes(name)?'deg':['headX','headY','bodyY','gazeX','gazeY','front','back','far'].includes(name)?'px':'');}
      if((!this.quiet||age<1.1)&&now>=this.blinkAt&&this.blinkStart<0){this.blinkStart=now;this.blinkAt=now+4600+(this.state==='thinking'?1200:0);}
      let open=1;if(this.blinkStart>=0){const t=(now-this.blinkStart)/145;if(t>=1)this.blinkStart=-1;else open=1-Math.sin(t*Math.PI)*.97;}
      this.write('eyeOpen',open);this.write('attention',this.state==='listening'?.55+voice*.45:.3);this.write('spark',success);this.write('greet',greeting,'deg');
      if(this.debug){this.sample.push(actualDt*1000);if(this.sample.length===240){const mean=this.sample.reduce((a,b)=>a+b,0)/this.sample.length;console.info('[Talby motion sample]',JSON.stringify({frames:240,meanFrameMs:+mean.toFixed(2),estimatedFps:+(1000/mean).toFixed(1),maxFrameMs:+Math.max(...this.sample).toFixed(2),note:'One visible browser sample; not a device-wide performance guarantee.'}));this.debug=false;}}
    }
    destroy(){this.observer.disconnect();this.intersection.disconnect();this.el.removeEventListener('keydown',this.onKey);this.stage.removeEventListener('pointermove',this.onMove);this.stage.removeEventListener('pointerleave',this.onLeave);this.stage.removeEventListener('click',this.onPress);this.stage.removeEventListener('focusin',this.onFocus);this.el.classList.remove('motion-ready');}
  }
  const api={mount(root=document){root.querySelectorAll('[data-reactive]').forEach(el=>{if(!instances.has(el))instances.set(el,new TurtleMotion(el));});schedule();},input(level){instances.forEach(i=>i.input(level));},react(kind){instances.forEach(i=>i.react(kind));},setReduced(value){if(userReduced!==value){userReduced=value;reduced();}}};
  window.TalbyMotion=api;api.mount();
  const visibility=()=>{if(document.hidden)stop();else schedule();};document.addEventListener('visibilitychange',visibility);
  const reduced=()=>{if(calm()){stop();instances.forEach(i=>i.el.classList.remove('motion-ready'));}else{instances.forEach(i=>i.el.classList.add('motion-ready'));schedule();}};preference.addEventListener('change',reduced);reduced();
  document.addEventListener('input',event=>{if(event.target.id==='command'||event.target.id==='pill-command')api.react('typing');},{passive:true});
  addEventListener('pagehide',()=>{stop();instances.forEach(i=>i.destroy());instances.clear();preference.removeEventListener('change',reduced);document.removeEventListener('visibilitychange',visibility);},{once:true});
})();
