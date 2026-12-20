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
  // Stretch the shell from its previous footprint. Never distort the lettering.
  const request = bubble.closest('button');
  let shell, label;
  function cancelMorph() { shell?.cancel(); label?.cancel(); }
  reduce.addEventListener('change',cancelMorph);
  document.querySelector('.freeze').addEventListener('click',cancelMorph);
  function setRequest(text) {
    if (text === bubble.textContent) return;
    cancelMorph();
    const animate = canMove() && window.scrollY < innerHeight*.29 &&
      !matchMedia('(prefers-reduced-transparency:reduce), (forced-colors:active)').matches;
    const before = animate && request.getBoundingClientRect();
    bubble.textContent = text;
    if (!before || !before.width) return;
    const after = request.getBoundingClientRect();
    if (!after.width) return;
    const x = before.width/after.width, y = before.height/after.height;
    shell = request.animate([
      {transform:'scale('+x+','+y+')'}, {transform:'scale(1)'}
    ], {pseudoElement:'::before',duration:510,easing:'cubic-bezier(.18,.85,.23,1.08)'});
    label = bubble.animate([
      {opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'none'}
    ], {duration:280,delay:90,fill:'backwards',easing:'ease-out'});
  }
  // Tie the request in the landscape to the actual simulated outcome below.
  document.addEventListener('talby:scene', e => {
    setRequest('“'+e.detail.say+'”');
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
// Native buttons keep all comparison panels readable without JavaScript.
;(() => {
  const section = document.getElementById('why-talby');
  if (!section) return;
  const bar = section.querySelector('.proof-switch');
  const controls = Array.from(bar.children);
  const pages = controls.map(button => document.getElementById(button.getAttribute('aria-controls')));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, visible = false, entrance;
  let travel=0,previous=0;
  const x={x:0,v:0},width={x:0,v:0};
  function align(animate=false){
    const active=controls[current],left=active.offsetLeft,size=active.offsetWidth;
    const paint=()=>{
      bar.style.setProperty('--x',x.x+'px');
      bar.style.setProperty('--w',width.x+'px');
    };
    cancelAnimationFrame(travel);
    const glass=window.TalbyGlass;
    if(animate!==true||!glass||reduce.matches||!visible||document.body.classList.contains('stopped')){
      x.x=left;width.x=size;previous=x.v=width.v=0;paint();return;
    }
    bar.classList.add('spring');
    const tick=now=>{
      const dt=previous?Math.min(.05,(now-previous)/1000):1/60;
      previous=now;
      const moving=glass.stepSpring(x,left,glass.SPRINGS.slide,dt);
      const resizing=glass.stepSpring(width,size,glass.SPRINGS.slide,dt);
      paint();
      if(moving||resizing)travel=requestAnimationFrame(tick);
      else previous=0;
    };
    travel=requestAnimationFrame(tick);
  }
  function choose(index) {
    current = index;
    controls.forEach((b,i) => {
      b.setAttribute('aria-pressed',String(i===index));
      pages[i].hidden=i!==index;
    });
    align(true);
    entrance?.cancel();
    if (!reduce.matches && visible && !document.body.classList.contains('stopped')) {
      entrance=pages[index].querySelector('.proof-data').animate(
        [{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
        {duration:360,easing:'cubic-bezier(.18,.8,.24,1)'});
    }
  }
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  let frame;
  section.addEventListener('pointermove',event=>{
    if (!fine.matches || reduce.matches || document.body.classList.contains('stopped')) return;
    const sheet=event.target.closest('.proof-data');
    if (!sheet) return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      const box=sheet.getBoundingClientRect();
      sheet.style.setProperty('--light-x',event.clientX-box.left+'px');
      sheet.style.setProperty('--light-y',event.clientY-box.top+'px');
    });
  });
  section.addEventListener('pointerout',e=>{
    const sheet=e.target.closest('.proof-data');
    if(!sheet||sheet.contains(e.relatedTarget))return;
    cancelAnimationFrame(frame);
    sheet.style.removeProperty('--light-x');sheet.style.removeProperty('--light-y');
  });
  bar.addEventListener('keydown',e=>{
    const i=controls.indexOf(e.target);
    if(i<0||e.altKey||e.ctrlKey||e.metaKey)return;
    const target={ArrowLeft:(i+controls.length-1)%controls.length,ArrowRight:(i+1)%controls.length,Home:0,End:controls.length-1}[e.key];
    if(!Number.isInteger(target))return;
    e.preventDefault();controls[target].focus({preventScroll:true});choose(target);
  });
  bar.hidden = false;
  choose(0);
  controls.forEach((button,index)=>button.addEventListener('click',()=>choose(index)));
  new ResizeObserver(align).observe(bar);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;},{rootMargin:'500px'}).observe(section);
  const stopMotion=()=>{
    entrance?.cancel();cancelAnimationFrame(frame);align();
    for(const sheet of section.querySelectorAll('.proof-data')){
      sheet.style.removeProperty('--light-x');sheet.style.removeProperty('--light-y');
    }
  };
  window.addEventListener('blur',stopMotion);
  reduce.addEventListener('change',stopMotion);
  new MutationObserver(()=>{if(document.body.classList.contains('stopped'))stopMotion();}).observe(document.body,{attributeFilter:['class']});
  document.fonts.ready.then(()=>{align();bar.classList.add('ready')});
})();
