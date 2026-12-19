(() => {
  'use strict';
  const url = document.currentScript.dataset.motionSrc;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const trip = document.querySelector('.journey');
  const turtle = document.querySelector('.traveller .turtle-head');
  const bubble = document.getElementById('words');
  const canMove = () => !reduce.matches && !trip.classList.contains('stopped');
  // Give the first paint to the landscape. Load choreography only on intentional input.
  const signals = ['pointermove','pointerdown','wheel','keydown'];
  function load() {
    if (reduce.matches || document.body.classList.contains('stopped')) return;
    signals.forEach(name => window.removeEventListener(name,load));
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => {
      if (!window.gsap || !turtle) return;
      const aim = gsap.quickTo(turtle,'--nod',{duration:.72,ease:'power3.out'});
      window.addEventListener('pointermove', e => {
        if (e.pointerType!=='mouse' || !canMove() || window.scrollY>innerHeight*.45) return;
        aim((e.clientY/innerHeight-.55)*14);
      },{passive:true});
      const rest = () => { aim.tween.pause(); turtle.style.setProperty('--nod',0); };
      reduce.addEventListener('change',rest);
      document.querySelector('.freeze').addEventListener('click',rest);
      document.documentElement.addEventListener('pointerleave',()=>{if(canMove()) aim(0);});
    };
    document.head.append(script);
  }
  signals.forEach(name=>window.addEventListener(name,load,{passive:true}));
  // Tie the request in the landscape to the actual simulated outcome below.
  document.addEventListener('talby:scene', e => {
    bubble.textContent = '“'+e.detail.say+'”';
    const panel = document.querySelector('.requests');
    const selected = panel.querySelector('[aria-pressed=true]');
    if (!selected) return;
    const x = selected.offsetLeft, width = selected.offsetWidth;
    const props = {'--pick-x':x+'px','--pick-width':width+'px'};
    if (window.gsap && canMove() && panel.style.getPropertyValue('--pick-x')) {
      gsap.to(panel,{...props,duration:.64,ease:'power3.out',overwrite:'auto'});
    } else for (const [k,v] of Object.entries(props)) panel.style.setProperty(k,v);
  });
  const panel = document.querySelector('.requests');
  const desk = document.getElementById('desk');
  // Draw a single pen stroke across the new split, following the meeting edges.
  const pen = document.createElementNS('http://www.w3.org/2000/svg','svg');
  pen.setAttribute('class','pen');
  pen.setAttribute('viewBox','0 0 30 300');
  pen.setAttribute('preserveAspectRatio','none');
  pen.setAttribute('aria-hidden','true');
  const stroke = document.createElementNS(pen.namespaceURI,'path');
  stroke.setAttribute('d','M16 5 Q10 83 15 150 T13 295');
  stroke.setAttribute('pathLength','1');
  pen.append(stroke);
  desk.querySelector('.wins').append(pen);
  let ink;
  const clear = () => { ink?.kill(); pen.style.opacity = '0'; };
  reduce.addEventListener('change',clear);
  new MutationObserver(() => {
    clear();
    if (!window.gsap || !canMove() || desk.dataset.phase!=='done' || desk.dataset.scene!=='split') return;
    ink = gsap.timeline().set(pen,{opacity:1})
      .fromTo(stroke,{strokeDashoffset:1},{strokeDashoffset:0,duration:.72,ease:'power2.inOut'})
      .to(pen,{opacity:0,duration:.65},'+=.32');
  }).observe(desk,{attributeFilter:['data-phase']});
  const align = () => {
    const active = panel.querySelector('[aria-pressed=true]');
    if (!active) return;
    window.gsap?.killTweensOf(panel);
    panel.style.setProperty('--pick-x',active.offsetLeft+'px');
    panel.style.setProperty('--pick-width',active.offsetWidth+'px');
  };
  new ResizeObserver(align).observe(panel);
  document.fonts.ready.then(align);
  reduce.addEventListener('change',align);
  align();
})();
