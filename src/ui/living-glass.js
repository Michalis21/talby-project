'use strict';
(() => {
  const root = document.documentElement;
  const form = document.getElementById('command-form');
  const host = form || document.getElementById('desktop-pill');
  if (!host) return;
  const surface = form || document.getElementById('pill-surface');
  const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce)');
  const echo = document.createElement('span');
  const glint = document.createElement('i');
  echo.id = 'liquidEcho';
  echo.setAttribute('aria-hidden', 'true');
  echo.append(glint);
  form?.append(echo);

  // The displacement map depends on the lens shape only. Never sample screen pixels.
  let map, resizeTimer, lastSize;
  function lens() {
    if (!form || !enabled) return;
    const w = form.offsetWidth, h = form.offsetHeight;
    if (!w || !h || lastSize === w + 'x' + h) return;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(w,h), r = h / 2;
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const dx = x - Math.max(r,Math.min(w-r,x)), dy = y-r;
      const distance = Math.hypot(dx,dy) || 1;
      const bend = 110 * Math.min(1,distance/r) ** 4 / distance;
      const i = (y*w+x)*4;
      image.data[i] = 128 - dx*bend;
      image.data[i+1] = 128 - dy*bend;
      image.data[i+3] = 255;
    }
    ctx.putImageData(image,0,0);
    if (!map) {
      const svg = (name, attrs) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg',name);
        for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
        return el;
      };
      const defs = svg('svg',{width:0,height:0,'aria-hidden':true});
      defs.style.position = 'fixed';
      const filter = svg('filter',{id:'lg-curve',x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
      map = svg('feImage',{result:'normal',width:'100%',height:'100%',preserveAspectRatio:'none'});
      filter.append(map,svg('feDisplacementMap',{in:'SourceGraphic',in2:'normal',scale:20,xChannelSelector:'R',yChannelSelector:'G'}));
      defs.append(filter);
      document.body.append(defs);
    }
    map.setAttribute('href',canvas.toDataURL());
    form.style.setProperty('--lg-lens','blur(10px) url("#lg-curve")');
    lastSize = w + 'x' + h;
  }

  // Normalized coordinates keep the reflection anchored through native resizes.
  const rest = {x:.26,y:0,lift:0,press:0};
  const state = {...rest}, target = {...rest}, velocity = {};
  let frame = 0, last = 0, enabled = false, pointer, control;
  const clamp = n => Math.min(1,Math.max(0,n));
  function paint(now) {
    const dt = Math.min(.025,(now-(last || now-16))/1000);
    last = now;
    let moving = false;
    for (const key of Object.keys(state)) {
      const delta = target[key]-state[key];
      const k = key==='press' && target.press ? 680 : key==='x' ? 270 : 155;
      velocity[key] += (delta*k - velocity[key]*1.65*Math.sqrt(k))*dt;
      state[key] += velocity[key]*dt;
      if (Math.abs(delta)+Math.abs(velocity[key])>.001) moving = true;
      else { state[key]=target[key]; velocity[key]=0; }
    }
    const {x,y,lift,press} = state;
    const property = (key,n,unit='') => surface.style.setProperty('--'+key,n.toFixed(4)+unit);
    property('lg-light',x*100,'%');
    property('lg-high',y*65-15,'%');
    property('lg-flare',.10+lift*.26);
    property('bendX',(x-.5)*5*lift,'px');
    property('bendY',(y-.5)*4*lift,'px');
    property('wide',1+lift*(form ? .004:.012)-press*.012);
    property('tall',1+lift*(form ? .058:.032)-press*.079);
    if (form) {
      glint.style.opacity = String(clamp(lift*.7));
      glint.style.transform = 'translate3d(calc('+x*100+'cqw - 50%),0,0) scaleX('+(1+Math.min(.6,Math.abs(velocity.x)*.18))+')';
    }
    frame = moving ? requestAnimationFrame(paint) : 0;
    if (!moving) last = 0;
  }
  function wake() { if (enabled && !frame) frame=requestAnimationFrame(paint); }
  let pointerFrame=0;
  function leave() {
    cancelAnimationFrame(pointerFrame);pointerFrame=0;
    pointer = null;
    if (control) {
      control.style.removeProperty('--lg-x');
      control.style.removeProperty('--lg-y');
      control = null;
    }
    Object.assign(target,rest);
    wake();
  }
  function track(e) {
    if (!enabled || !e.isPrimary || (form&&document.querySelector('dialog[open]'))) return;
    const next = root.dataset.response ? null : e.target.closest('button,select');
    if (next !== control) {
      control?.style.removeProperty('--lg-x');
      control?.style.removeProperty('--lg-y');
      control = next;
    }
    if (control) {
      const b = control.getBoundingClientRect();
      control.style.setProperty('--lg-x',e.clientX-b.left+'px');
      control.style.setProperty('--lg-y',e.clientY-b.top+'px');
    }
    const r = surface.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = e.clientX-r.left, y = e.clientY-r.top;
    const distance = Math.hypot(Math.max(0,-x,x-r.width),Math.max(0,-y,y-r.height));
    const lift = clamp(1-distance/(form?46:10))**2;
    if (!lift && !target.lift) return;
    target.lift = lift;
    target.x = lift ? clamp(x/r.width) : rest.x;
    target.y = lift ? clamp(y/r.height) : rest.y;
    wake();
  }
  document.addEventListener('pointermove',e=>{
    if(!enabled||!e.isPrimary||e.pointerType==='touch'||e.target.closest?.('dialog'))return;
    cancelAnimationFrame(pointerFrame);
    pointerFrame=requestAnimationFrame(()=>{pointerFrame=0;track(e);});
  },{passive:true});
  host.addEventListener('pointerdown',e => {
    if (!enabled || !e.isPrimary || e.button!==0) return;
    track(e);
    pointer = e.pointerId;
    target.press = 1;
    wake();
    if (!form) return;
    const wave = document.createElement('b');
    wave.style.left = target.x*100+'%';
    wave.style.top = target.y*100+'%';
    echo.append(wave);
    const ripple = wave.animate([{opacity:.85,transform:'scale(.16,.3)'},{opacity:0,transform:'scale(4.4,1.65)'}],
      {duration:810,easing:'cubic-bezier(.14,.66,.23,1)'});
    ripple.onfinish = ripple.oncancel = () => wave.remove();
  });
  function release(e) {
    if (pointer!==e.pointerId) return;
    if (e.pointerType==='touch' || e.type==='pointercancel') return leave();
    pointer = null;
    target.press = 0;
    wake();
  }
  window.addEventListener('pointerup',release,true);
  window.addEventListener('pointercancel',release,true);
  document.addEventListener('pointerleave',leave);
  window.addEventListener('blur',leave);
  // Move only the selected backplate. Labels and keyboard hit targets stay anchored.
  let selection;
  document.addEventListener('click', event => {
    const button = event.target.closest('.settings-map button,.plan-interval-option');
    if (!button || !enabled || button.closest('[data-optics]')) return;
    const group = button.closest('.settings-map') ? '.settings-map' : '.plan-interval';
    const current = '[aria-current=true],[aria-checked=true]';
    const prior = button.closest(group).querySelector(current);
    if (!prior || prior===button) return;
    const from = prior.getBoundingClientRect();
    requestAnimationFrame(() => {
      const next = document.querySelector('#modal '+group)?.querySelector(current);
      if (!enabled || !next || !next.offsetWidth) return;
      const to = next.getBoundingClientRect();
      const dx = from.left - to.left + (from.width-to.width)/2;
      if (Math.abs(dx)<1 || Math.abs(dx)>innerWidth/2) return;
      const ratio = from.width/to.width;
      selection?.cancel();
      selection = next.animate([
        {transform:'translateX('+dx+'px) scaleX('+ratio+')'},
        {transform:'translateX('+dx*.36+'px) scale('+(1.14+(ratio-1)*.36)+',.92)',offset:.52},
        {transform:'translateX(0) scale(1)'}
      ],{pseudoElement:'::before',duration:560,easing:'cubic-bezier(.18,.72,.24,1)'});
    });
  },true);

  function preferences() {
    const {motion,surfaces,contrast} = root.dataset;
    const active = !document.hidden && !media.matches && motion!=='reduce' && surfaces!=='opaque' && contrast!=='strong';
    if (enabled===active && velocity.x!=null) return;
    enabled = active;
    selection?.cancel();
    leave();
    cancelAnimationFrame(frame);
    frame = last = 0;
    for (const key in rest) {state[key]=rest[key];velocity[key]=0;}
    for (const key of ['lg-light','lg-high','lg-flare','bendX','bendY','wide','tall']) surface.style.removeProperty('--'+key);
    echo.getAnimations({subtree:true}).forEach(a=>a.cancel());
    glint.style.opacity = '0';
    if (active) lens();
    else { lastSize=null; surface.style.removeProperty('--lg-lens'); }
  }
  media.addEventListener('change',preferences);
  document.addEventListener('visibilitychange',preferences);
  new MutationObserver(preferences).observe(root,{attributeFilter:['data-motion','data-surfaces','data-contrast']});
  if (form) new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(lens,120);
  }).observe(form);
  preferences();
})();
