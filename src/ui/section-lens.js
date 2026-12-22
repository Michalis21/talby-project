'use strict';
// A single glass plate under native controls. Measure only when geometry or
// selection changes. Retarget the spring in place, including its velocity.
window.mountSectionLens=function(nav,dialog){
  const root=document.documentElement;
  const links=[...nav.querySelectorAll('button')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce)');
  const events=new AbortController(), options={signal:events.signal};
  const plate=document.createElement('span');
  plate.className='section-glass';
  plate.setAttribute('aria-hidden','true');
  const current=()=>nav.querySelector('[aria-current=true],[aria-selected=true]')||links[0];
  const allowed=()=>!reduced.matches&&root.dataset.motion!=='reduce'&&root.dataset.surfaces!=='opaque'&&root.dataset.contrast!=='strong'&&!document.hidden;
  const x={x:0,v:0},w={x:0,v:0},press={x:0,v:0};
  let frame=0,last=0,left=0,width=0,held=0;
  function paint(){
    const squeeze=press.x*.035;
    const stretch=Math.min(.09,Math.abs(x.v)/9000);
    const scale=(1+stretch+squeeze)*w.x/width;
    plate.style.transform='translate3d('+x.x+'px,0,0) scale('+scale+','+(1+squeeze-stretch*.42)+')';
  }
  function tick(now){
    const dt=last?Math.min(.045,(now-last)/1000):1/60;
    const {SPRINGS,stepSpring}=window.TalbyGlass;
    const move=stepSpring(x,left,SPRINGS.slide,dt);
    const size=stepSpring(w,width,SPRINGS.slide,dt);
    const down=stepSpring(press,held,SPRINGS.press,dt);
    paint();
    frame=move||size||down?requestAnimationFrame(tick):0;
    last=frame?now:0;
  }
  function wake(){
    if(!frame&&plate.isConnected)frame=requestAnimationFrame(tick);
  }
  function detach(){
    cancelAnimationFrame(frame);frame=last=held=press.x=press.v=0;
    plate.remove();delete nav.dataset.optics;
  }
  function sync(){
    if(!nav.isConnected||!dialog.open){dispose();return;}
    if(!allowed()||!window.TalbyGlass){detach();return;}
    const link=current();
    if(!link?.offsetWidth){detach();return;}
    left=link.offsetLeft;width=link.offsetWidth;
    plate.style.top=link.offsetTop+'px';
    plate.style.height=link.offsetHeight+'px';
    plate.style.width=width+'px';
    if(!plate.isConnected){
      x.x=left;w.x=width;x.v=w.v=0;
      nav.append(plate);nav.dataset.optics='ready';paint();
    }else{paint();wake();}
  }
  const resize=new ResizeObserver(sync);
  for(const node of [nav,...links])resize.observe(node);
  const changes=new MutationObserver(sync);
  changes.observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current','aria-selected']});
  changes.observe(root,{attributes:true,attributeFilter:['data-motion','data-surfaces','data-contrast']});
  changes.observe(dialog,{attributes:true,attributeFilter:['open']});
  changes.observe(document.getElementById('modal-content'),{childList:true});
  function dispose(){
    events.abort();changes.disconnect();resize.disconnect();detach();
  }
  nav.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
    const i=links.indexOf(e.target),last=links.length-1;
    if(i<0)return;
    const j={ArrowRight:i===last?0:i+1,ArrowLeft:i===0?last:i-1,Home:0,End:last}[e.key];
    if(Number.isInteger(j)){e.preventDefault();links[j].focus();}
  },options);
  nav.addEventListener('pointerdown',e=>{if(e.button===0){held=1;wake();}},options);
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{
    if(held){held=0;wake();}
  },options);
  document.addEventListener('visibilitychange',sync,options);
  reduced.addEventListener('change',sync,options);
  if(dialog.open)sync();
  return dispose;
};
