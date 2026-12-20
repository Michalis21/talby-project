'use strict';
// A single optical surface behind native settings links. Only the selector geometry
// enters the renderer. No screen captures, text textures or hidden copies of controls.
window.mountSectionLens=function(nav,dialog){
  const root=document.documentElement;
  const links=[...nav.querySelectorAll('button')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce)');
  const events=new AbortController(), options={signal:events.signal};
  let view,engine,off=false;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  const current=()=>nav.querySelector('[aria-current=true]')||links[0];
  const allowed=()=>!reduced.matches&&root.dataset.motion!=='reduce'&&root.dataset.surfaces!=='opaque'&&root.dataset.contrast!=='strong'&&!document.hidden;
  function detach(){
    if(view){engine.remove(view);view=null;}
    canvas.remove();delete nav.dataset.optics;
  }
  function attach(){
    if(off||!nav.isConnected||!dialog.open||!allowed()){detach();return;}
    if(view)return;
    if(!window.TalbyGlass){loadEngine();return;}
    const {getGlassEngine,stepSpring,SPRINGS,surfaceColorOf}=window.TalbyGlass;
    engine=getGlassEngine();
    if(!engine)return;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    nav.append(canvas);
    let active=false,hover=0;
    const x={x:0,v:0},w={x:0,v:0},press={x:0,v:0};
    let aim,width,height,y,surface;
    function measure(){
      const link=current();
      width=link.offsetWidth;
      aim=link.offsetLeft+width/2;
      height=link.offsetHeight;
      y=link.offsetTop+height/2;
      surface=engine.resolveColor(surfaceColorOf(nav)).slice(0,3);
      if(!active){x.x=aim;w.x=width;active=true;}
    }
    measure();
    view={
      canvas,ctx,visible:true,dirty:true,
      measure,press(value){hover=value;engine.wake();},
      step(dt){
        const a=stepSpring(x,aim,SPRINGS.slide,dt);
        const b=stepSpring(w,width,SPRINGS.slide,dt);
        const c=stepSpring(press,hover,SPRINGS.press,dt);
        return a||b||c;
      },
      lens(){
        const box=nav.getBoundingClientRect();
        if(!width||!height||!box.width)return null;
        const p=Math.max(0,Math.min(1,press.x));
        return {left:0,top:0,width:nav.clientWidth,height:nav.clientHeight,unit:height/80,
          cx:x.x-nav.scrollLeft,cy:y,hx:w.x/2*(1+.035*p),hy:height/2*(1+.06*p),radius:999,
          bodyX:0,bevel:34,shadow:.08,shadowSoftness:18,shadowOffset:7,
          strength:.12+.38*p,color:matchMedia('(prefers-color-scheme: dark)').matches?[.025,.34,.27]:[.70,.92,.84],surface,edgeClear:0,
          cursorLight:true,pointerLight:true,screenX:box.left,screenY:box.top};
      },
      drawn(){if(view===this)nav.dataset.optics='ready';},
      lost(){off=true;detach();}
    };
    engine.add(view);
  }
  function sync(){
    if(!nav.isConnected||!dialog.open){dispose();return;}
    if(!allowed()){detach();return;}
    try{
      attach();
      if(view){view.measure();view.dirty=true;engine.wake();}
    }catch{off=true;detach();}
  }
  const resize=new ResizeObserver(sync);
  for(const node of [nav,...links])resize.observe(node);
  const changes=new MutationObserver(sync);
  changes.observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  changes.observe(root,{attributes:true,attributeFilter:['data-motion','data-surfaces','data-contrast','data-theme']});
  changes.observe(dialog,{attributes:true,attributeFilter:['open']});
  changes.observe(document.getElementById('modal-content'),{childList:true});
  function dispose(){
    events.abort();changes.disconnect();resize.disconnect();detach();
  }
  nav.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const i=links.indexOf(e.target),last=links.length-1;
    if(i<0)return;
    const j={ArrowRight:i===last?0:i+1,ArrowLeft:i===0?last:i-1,Home:0,End:last}[e.key];
    if(Number.isInteger(j)){e.preventDefault();links[j].focus();}
  },options);
  nav.addEventListener('pointerdown',e=>{if(e.button===0)view?.press(1);},options);
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>view?.press(0),options);
  nav.addEventListener('scroll',()=>{canvas.style.transform='translateX('+nav.scrollLeft+'px)';if(view){view.dirty=true;engine.wake();}},options);
  document.addEventListener('visibilitychange',sync,options);
  reduced.addEventListener('change',sync,options);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',sync,options);
  // Only load WebGL on a settings visit where motion is allowed.
  function loadEngine(){
    let script=document.getElementById('glass-runtime');
    if(!script){script=document.createElement('script');script.id='glass-runtime';script.src='glass-vendor.js';script.onerror=()=>script.remove();document.head.append(script);}
    script.addEventListener('load',sync,options);
  }
  if(dialog.open)sync();
  return dispose;
};
