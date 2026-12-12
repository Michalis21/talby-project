'use strict';
// Talby Tide: the living light of the interface (app and pill).
// One tiny canvas renderer, original to Talby: the voice is a layered water
// surface that follows the real microphone level, thinking is drifting
// underwater light, multi-step work is a tide that fills to the real step
// progress, and a finished action sends one ripple from the turtle.
// Cost rules: draws only while something is moving, stops when idle, hidden
// or under reduced motion, never touches layout, and reads no user content.
(function(){
  if(window.TalbyTide)return;
  const reducedQuery=matchMedia('(prefers-reduced-motion: reduce)');
  const calm=()=>reducedQuery.matches||document.documentElement.dataset.motion==='reduce';
  const TAU=Math.PI*2;
  const instances=new Set();

  function readRgb(element,name,fallback){
    const raw=getComputedStyle(element).getPropertyValue(name).trim();
    const parts=raw.split(/[\s,]+/).map(Number).filter(Number.isFinite);
    return parts.length>=3?parts.slice(0,3):fallback;
  }
  const rgba=(c,a)=>`rgba(${c[0]},${c[1]},${c[2]},${Math.max(0,Math.min(1,a)).toFixed(3)})`;

  function create(canvas,options={}){
    const ctx=canvas.getContext('2d',{alpha:true});
    if(!ctx)return null;
    const opts={floor:.5,amplitude:.42,origin:null,style:'capsule',glow:0,...options};
    let calmKey='',lastPaint=0,mode='off',level=0,shown=0,velocity=0,progress=null,shownProgress=0,frame=0,last=0,t=0,ripples=[],width=0,height=0,ratio=1,colour=null,warm=null,coral=null,blend='lighter',lastLevelAt=0;

    let dirty=true;
    const observer=new ResizeObserver(()=>{dirty=true;schedule();});observer.observe(canvas);
    function measure(){
      // Style and size are read only when something changed, never per frame.
      if(!dirty)return;dirty=false;
      const rect=canvas.getBoundingClientRect();
      ratio=Math.min(opts.maxRatio||2,window.devicePixelRatio||1);
      const w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));
      if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
      width=w;height=h;
      colour=readRgb(canvas,'--tide-rgb',[63,208,182]);
      warm=readRgb(canvas,'--tide-warm-rgb',[242,176,120]);
      coral=readRgb(canvas,'--tide-coral-rgb',[240,140,120]);
      blend=getComputedStyle(canvas).getPropertyValue('--tide-blend').trim()==='normal'?'source-over':'lighter';
    }
    function active(){return ['listen','think','work'].includes(mode)||ripples.length>0||shown>.004;}
    function schedule(){
      if(frame||document.hidden||!canvas.isConnected)return;
      if(calm()){const key=mode+'|'+progress+'|'+dirty;if(key===calmKey)return;calmKey=key;measure();paint(0);return;}
      frame=requestAnimationFrame(tick);
    }
    function tick(now){
      frame=0;
      const dt=Math.min(64,last?now-last:16)/1000;last=now;t+=dt;
      // A critically damped spring follows the voice: quick to rise, softer to fall.
      const target=mode==='listen'?level:0;
      if(mode==='listen'&&now-lastLevelAt>520)level*=.9; // no fresh level: let the swell settle
      const stiffness=target>shown?190:70,damping=target>shown?24:15;
      velocity+=(stiffness*(target-shown)-damping*velocity)*dt;shown+=velocity*dt;
      if(shown<0){shown=0;velocity=0;}
      if(progress!==null)shownProgress+=(progress-shownProgress)*Math.min(1,dt*5);
      if(opts.fps&&now-lastPaint<1000/opts.fps-2&&active()){frame=requestAnimationFrame(tick);return;}
      lastPaint=now;measure();paint(now);
      ripples=ripples.filter(r=>now-r.start<r.life);
      // Idle swell is painted once and left to the compositor to sway (see tide.css).
      if(active())frame=requestAnimationFrame(tick);else{last=0;if(mode!=='swell')ctx.clearRect(0,0,width,height);}
    }

    function waveLayer(base,amp,k,speed,phase,fillAlpha,lineAlpha,lineWidth,stroke){
      const steps=Math.min(160,Math.max(24,Math.round(width/(8*ratio))));
      ctx.beginPath();
      for(let i=0;i<=steps;i++){
        const x=i/steps*width,u=i/steps;
        const envelope=Math.pow(Math.sin(Math.PI*u),.9)*(.72+.28*Math.sin(u*3.1+t*.55+phase));
        const y=base-amp*envelope*(Math.sin(u*k*TAU+t*speed+phase)*.62+Math.sin(u*k*2.3*TAU-t*speed*1.4+phase*2)*.38);
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      if(lineAlpha>0){ctx.strokeStyle=stroke||rgba(colour,lineAlpha);ctx.lineWidth=lineWidth*ratio;ctx.lineJoin='round';if(opts.glow&&lineAlpha>.5){ctx.shadowColor=rgba(colour,.9);ctx.shadowBlur=opts.glow*ratio;}ctx.stroke();ctx.shadowBlur=0;}
      if(fillAlpha>0){
        ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.closePath();
        const gradient=ctx.createLinearGradient(0,base-amp,0,height);
        gradient.addColorStop(0,rgba(colour,fillAlpha));gradient.addColorStop(1,rgba(colour,fillAlpha*.15));
        ctx.fillStyle=gradient;ctx.fill();
      }
    }
    function caustics(strength,drift){
      const blobs=5;
      for(let i=0;i<blobs;i++){
        const s=.23+i*.071,p=i*1.7;
        const x=drift>1?((i/blobs)*1.4*width+t*46*ratio*drift)%(width*1.4)-.2*width:width*(.5+.48*Math.sin(t*s+p));
        const y=height*(.5+.55*Math.cos(t*s*1.3+p*1.3));
        const r=Math.max(height*1.15,width*.16)*(0.8+.25*Math.sin(t*.7+p));
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,rgba(colour,strength));g.addColorStop(.55,rgba(colour,strength*.35));g.addColorStop(1,rgba(colour,0));
        ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
      }
    }
    function progressTide(){
      const edge=width*Math.max(0,Math.min(1,shownProgress));
      ctx.beginPath();ctx.moveTo(0,0);
      const steps=12;
      for(let i=0;i<=steps;i++){const y=i/steps*height;ctx.lineTo(edge+3*ratio*Math.sin(i*.9+t*5),y);}
      ctx.lineTo(0,height);ctx.closePath();
      const g=ctx.createLinearGradient(0,0,Math.max(1,edge),0);
      g.addColorStop(0,rgba(colour,.05));g.addColorStop(1,rgba(colour,.2));
      ctx.fillStyle=g;ctx.fill();
      ctx.beginPath();
      for(let i=0;i<=steps;i++){const y=i/steps*height,x=edge+3*ratio*Math.sin(i*.9+t*5);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      ctx.strokeStyle=rgba(colour,.75);ctx.lineWidth=1.25*ratio;ctx.stroke();
    }
    function glint(alpha,period){
      // A bright run of light travelling along a crest: Talby is thinking.
      const g=((t/period)%1.3-.15)*width,span=width*.18;
      const grad=ctx.createLinearGradient(g-span,0,g+span,0);
      grad.addColorStop(0,rgba(colour,0));grad.addColorStop(.5,rgba(colour,alpha));grad.addColorStop(1,rgba(colour,0));
      return grad;
    }
    function shore(){
      const energy=mode==='listen'?.16+Math.min(1,shown):mode==='think'||mode==='work'?.12:mode==='off'?Math.min(1,shown):.05;
      const speed=mode==='swell'?.35:mode==='listen'?1:.7;
      const layers=5;
      for(let i=0;i<layers;i++){
        const depth=i/(layers-1);
        const base=height*(.3+depth*.5);
        const amp=height*(.04+.22*energy)*(.55+depth*.45);
        const lit=mode==='listen'?.18+.5*Math.min(1,shown):mode==='swell'?0:.08;
        const time=t;t=time*speed;
        waveLayer(base,amp,.6+i*.17,(i%2?-1:1)*(1.1+i*.25),i*1.9,i===layers-1?.05+lit*.12:0,.08+depth*.16+lit*depth,1+depth*.4);
        t=time;
      }
      if(mode==='think'||mode==='work'){const time=t;t=time*speed;waveLayer(height*.8,height*(.04+.22*energy),.6+4*.17,-2.1,4*1.9,0,1,2.2,glint(.85,mode==='work'?1.6:2.6));if(mode==='work')waveLayer(height*.55,height*.05,.6+2*.17,1.6,2*1.9,0,1,1.6,glint(.6,2.1));t=time;}
    }
    function paint(now){
      ctx.clearRect(0,0,width,height);
      ctx.globalCompositeOperation=blend;
      if(opts.style==='shore'){shore();ctx.globalCompositeOperation='source-over';paintRipples(now);return;}
      const base=height*(1-opts.floor*.25);
      if(mode==='listen'||(mode==='off'&&shown>.004)){
        const swell=(mode==='listen'?.14+.04*Math.sin(t*1.7):0)+Math.min(1,shown);
        const amp=height*opts.amplitude*swell;
        waveLayer(base,amp*.7,1.15,2.1,2.2,.10,.22,1);
        waveLayer(base,amp*.85,.85,-1.6,.9,.12,.32,1);
        waveLayer(base,amp,1,2.8,0,.16,.9,1.4);
      }else if(mode==='think'&&width<90*ratio){
        waveLayer(height*.5,height*.22,1,2,0,0,.35,1.2);waveLayer(height*.5,height*.22,1,2,0,0,1,1.6,glint(1,1.1));
      }else if(mode==='work'&&width<90*ratio){
        waveLayer(height*.5,height*.22,1.3,3.2,0,0,.35,1.2);waveLayer(height*.5,height*.22,1.3,3.2,0,0,1,1.6,glint(1,.7));
      }else if(mode==='think'){
        caustics(.26,1);
        waveLayer(base,height*.06,1,1.2,0,.08,.35,1);
      }else if(mode==='work'){
        if(progress!==null)progressTide();
        caustics(.18,1.8);
      }
      ctx.globalCompositeOperation='source-over';
      paintRipples(now);
    }
    function paintRipples(now){
      for(const r of ripples){
        const age=Math.min(1,(now-r.start)/r.life),c=r.tone==='coral'?coral:r.tone==='warm'?warm:colour;
        const ox=(r.x??.08)*width,oy=(r.y??.5)*height;
        const radius=age*Math.hypot(Math.max(ox,width-ox),height)*1.05;
        for(const [lag,alpha] of [[0,.85],[.16,.45]]){
          const a=Math.max(0,age-lag)/(1-lag);if(a<=0)continue;
          ctx.beginPath();if(opts.style==='shore')ctx.ellipse(ox,oy,a*radius,a*radius*.22,0,0,TAU);else ctx.arc(ox,oy,a*radius,0,TAU);
          ctx.strokeStyle=rgba(c,alpha*Math.pow(1-a,1.6));ctx.lineWidth=(opts.style==='shore'?2.4-a:1.6-a)*ratio;ctx.stroke();
        }
      }
    }

    const api={
      set(next={}){
        if('progress' in next){const p=Number(next.progress);progress=Number.isFinite(p)&&p>0?Math.min(1,p):null;if(progress===null)shownProgress=0;}
        if(next.mode&&next.mode!==mode){mode=next.mode;dirty=true;if(mode!=='listen'){level=0;}}
        schedule();
      },
      level(value){
        const v=Math.min(1,Math.max(0,Number(value)||0));
        lastLevelAt=performance.now();
        if(mode!=='listen'){level=0;return;}
        level=Math.sqrt(v);schedule();
      },
      ripple(tone='lagoon',origin){
        if(calm()||document.hidden)return;
        const o=origin||opts.origin||{};
        ripples.push({tone,x:o.x,y:o.y,start:performance.now(),life:tone==='coral'?720:1100});
        if(ripples.length>3)ripples.shift();
        schedule();
      },
      refresh(){dirty=true;schedule();},
      stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;ctx.clearRect(0,0,width,height);},
      get mode(){return mode;},
      get running(){return frame!==0;}
    };
    instances.add(api);
    return api;
  }

  function pause(){for(const tide of instances){if(document.hidden)tide.stop();else tide.refresh();}}
  document.addEventListener('visibilitychange',pause);
  reducedQuery.addEventListener?.('change',pause);

  function makeCanvas(parent,className){
    const layer=document.createElement('canvas');
    layer.className='tide-canvas '+className;layer.setAttribute('aria-hidden','true');
    parent.append(layer);return layer;
  }

  // Desktop pill wiring: follows data-mode / data-state / data-progress set by pill.js.
  function wirePill(pill){
    const surface=pill.querySelector('.pill-surface');if(!surface)return;
    const well=document.createElement('span');well.className='tide-well';well.setAttribute('aria-hidden','true');surface.append(well);
    const tide=create(makeCanvas(well,'tide-pill'),{floor:.62,amplitude:.4,origin:{x:.07,y:.5},glow:6});if(!tide)return;
    let previous=pill.dataset.mode;
    const sync=()=>{
      const m=pill.dataset.compact==='true'?'idle':pill.dataset.mode;
      const mapped=m==='listening'?'listen':m==='thinking'?'think':m==='working'?'work':'off';
      tide.set({mode:mapped,progress:pill.dataset.progress});
      if(m!==previous){
        if(m==='responding'&&['working','thinking'].includes(previous))tide.ripple('lagoon');
        else if(m==='error'&&previous!=='error')tide.ripple('coral');
        else if(m==='approval'&&previous!=='approval')tide.ripple('warm');
        previous=m;
      }
    };
    new MutationObserver(sync).observe(pill,{attributes:true,attributeFilter:['data-mode','data-compact','data-progress']});
    sync();
    window.talby?.subscribeLevel?.(value=>tide.level(value));
    window.TalbyTide.pill=tide;
  }

  // Main app wiring: the status signal and the shoreline follow body[data-assistant-state].
  function wireApp(body){
    const signal=document.getElementById('tide-signal');
    const tides=[];
    if(signal)tides.push(create(makeCanvas(signal,'tide-status'),{floor:.4,amplitude:.8,origin:{x:.5,y:.5}}));
    const conversation=document.querySelector('.conversation'),welcome=document.getElementById('welcome');
    let shoreline=null;
    // The old shoreline lines are gone: the Talby glow (glow.css) is the room's light now, so no canvas runs here.
    const live=tides.filter(Boolean);
    let previous=body.dataset.assistantState;
    const sync=()=>{
      const s=body.classList.contains('booting')?'thinking':body.dataset.assistantState||'idle';
      const mapped=s==='listening'?'listen':s==='thinking'?'think':s==='executing'?'work':'off';
      for(const tide of live)if(tide!==shoreline)tide.set({mode:mapped});
      // The glow brightens and quickens while Talby listens, thinks or works (glow.css reads data-glow).
      body.dataset.glow=mapped!=='off'?mapped:welcome&&!welcome.hidden?'welcome':'rest';
      if(s!==previous){
        const tone=s==='success'||(s==='idle'&&['executing','thinking'].includes(previous))?'lagoon':s==='error'?'coral':null;
        if(tone)for(const tide of live)tide.ripple(tone);
        previous=s;
      }
    };
    new MutationObserver(sync).observe(body,{attributes:true,attributeFilter:['data-assistant-state','class']});
    // A start-up or connection problem sends one coral ripple; recovery sends a lagoon one.
    const notice=document.getElementById('app-notice');
    if(notice){let shown=!notice.hidden;new MutationObserver(()=>{const now=!notice.hidden;if(now!==shown){shown=now;const tone=now?(notice.dataset.tone==='error'?'coral':null):'lagoon';if(tone)for(const tide of live)tide.ripple(tone);}}).observe(notice,{attributes:true,attributeFilter:['hidden','data-tone']});}
    if(welcome)new MutationObserver(sync).observe(welcome,{attributes:true,attributeFilter:['hidden']});
    sync();
    const form=document.getElementById('command-form'),light=conversation?.querySelector('.talby-glow');
    const quiet=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)');
    const calm=()=>document.hidden||quiet.matches||document.documentElement.dataset.motion==='reduce'||
      document.documentElement.dataset.surfaces==='opaque'||document.documentElement.dataset.contrast==='strong';
    let frame=0,x=0;
    form?.addEventListener('pointermove',event=>{
      if(event.pointerType!=='mouse'||calm())return;
      x=event.clientX;
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0;
        const rect=form.getBoundingClientRect();
        if(rect.width)form.style.setProperty('--light-x',Math.round(100*Math.max(0,Math.min(1,(x-rect.left)/rect.width)))+'%');
      });
    },{passive:true});
    let lastLift=0;
    window.talby?.subscribeLevel?.(value=>{
      for(const tide of live)tide.level(value);
      if(!light||body.dataset.glow!=='listen'||calm()||!Number.isFinite(value))return;
      const lift=1+Math.round(Math.sqrt(Math.max(0,Math.min(1,value)))*10)*.055;
      if(lift!==lastLift){light.style.setProperty('--voice-lift',String(lift));lastLift=lift;}
    });
    window.TalbyTide.app=live;
  }

  window.TalbyTide={create};
  const start=()=>{
    const pill=document.getElementById('desktop-pill');
    if(pill)wirePill(pill);
    else if(document.body?.classList.contains('nocturne-app'))wireApp(document.body);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
