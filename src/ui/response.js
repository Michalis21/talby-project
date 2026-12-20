'use strict';
// A single motion clock per renderer. The chat, editable fields and touch stay native.
(() => {
  const { gsap, ScrollTrigger, Lenis } = window;
  if (!gsap || !ScrollTrigger || !Lenis) return;
  const root = document.documentElement;
  const modal = document.getElementById('modal');
  const pill = document.getElementById('desktop-pill');
  const home = document.querySelector('.journey');
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const fine = matchMedia('(any-pointer: fine)');
  const enabled = () => !reduced.matches && root.dataset.motion !== 'reduce' &&
    !document.hidden && !document.body.classList.contains('stopped');
  gsap.registerPlugin(ScrollTrigger);
  gsap.ticker.lagSmoothing(0);
  let stopScroll, reveal, active, pulse, glint;
  const selector = 'button:not(:disabled),a.btn,select,.welcome-say,summary,.slider,.entry form';
  const reset = () => {
    cancelAnimationFrame(cursorFrame);cursorFrame=0;
    if (!active) return;
    glint.x.tween.kill();
    glint.y.tween.kill();
    for (const key of ['--lg-x','--lg-y']) active.style.removeProperty(key);
    active.removeAttribute('data-lit');
    active = null;
  };
  let cursorFrame=0;
  function followPointer(e) {
    cursorFrame=0;
    if(!e.target.isConnected||!e.target.matches(':hover')) return;
    if (e.pointerType !== 'mouse' || !enabled() || root.dataset.surfaces === 'opaque' || root.dataset.contrast === 'strong') return;
    const target = e.target.closest(selector);
    if (target !== active) reset();
    if (!target) return;
    const box = target.getBoundingClientRect();
    if (!active) {
      active = target;
      active.dataset.lit = '';
      active.style.setProperty('--lg-x', box.width/2+'px');
      active.style.setProperty('--lg-y', '0px');
      const follow = key => gsap.quickTo(active, key, {duration:.45, ease:'power3.out'});
      glint = {x:follow('--lg-x'), y:follow('--lg-y')};
    }
    glint.x(e.clientX-box.x);
    glint.y(e.clientY-box.y);
  }
  document.addEventListener('pointermove', e=>{
    if(e.pointerType!=='mouse'||!fine.matches||!enabled()||root.dataset.surfaces==='opaque'||root.dataset.contrast==='strong')return;
    cancelAnimationFrame(cursorFrame);
    cursorFrame=requestAnimationFrame(()=>followPointer(e));
  }, {passive:true});
  document.addEventListener('pointerleave', reset);
  document.addEventListener('pointerout', e => {
    if (active && !active.contains(e.relatedTarget)) reset();
  });
  window.addEventListener('blur', reset);

  // The lens moves independently of the underlying text and pointer target.
  function respond(target) {
    if (!enabled() || !target || root.dataset.surfaces==='opaque' || root.dataset.contrast==='strong') return;
    pulse?.revert();
    pulse = gsap.fromTo(target, {'--response':.25}, {
      '--response':0, duration:.84, ease:'power2.out',
      onComplete() { target.style.removeProperty('--response'); pulse=null; }
    });
  }
  document.addEventListener('pointerdown', e => {
    if (e.button===0) respond(e.target.closest(selector));
  },true);
  document.addEventListener('keydown',e=>{
    if(e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Enter'||e.key===' ')respond(e.target.closest('button:not(:disabled),summary,a.btn'));
  });
  document.addEventListener('change', e => respond(e.target.closest('select, .chrome-access-label, .route-option')));
  if (pill) new MutationObserver(() => respond(pill.querySelector('.pill-surface')))
    .observe(pill,{attributeFilter:['data-mode']});
  function scroll(wrapper) {
    const local = wrapper !== window;
    const lenis = new Lenis({
      wrapper, content:local ? wrapper : root, autoRaf:false, smoothWheel:true,
      lerp:local ? .145 : .115, syncTouch:false, anchors:false, autoResize:!local,
      prevent:el=>el.matches('select,textarea,input,[contenteditable=true],[data-lenis-prevent],.menu-panel,.settings-map')
    });
    const tick = time => lenis.raf(time*1000);
    const off = lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tick);
    const resize = new ResizeObserver(()=>lenis.resize());
    if (local) {
      resize.observe(wrapper);
      for (const child of wrapper.children) resize.observe(child);
    }
    return () => { resize.disconnect(); gsap.ticker.remove(tick); off(); lenis.destroy(); };
  }
  // A single, interruptible entrance on the surface that just opened.
  // Never move the pointer target, change focus, or animate transcript updates.
  const surfaces=new Set();
  function enter(node){
    if(!enabled()||node.hidden||!node.isConnected)return;
    for(const animation of surfaces)if(animation.effect?.target===node)animation.cancel();
    const animation=node.animate([{transform:'translateY(5px)'},{transform:'none'}],
      {duration:420,easing:'cubic-bezier(.16,.84,.21,1)'});
    surfaces.add(animation);
    animation.onfinish=animation.oncancel=()=>surfaces.delete(animation);
  }
  if(modal){
    const body=document.getElementById('modal-content');
    if(body)new MutationObserver(()=>{if(modal.open)enter(body);}).observe(body,{childList:true});
    const observer=new MutationObserver(records=>{for(const r of records)if(!r.target.hidden)enter(r.target);});
    for(const node of document.querySelectorAll('#plan-review,#inline-approval,#personal-noticed-panel,#personal-learning-panel,#personal-shortcuts-panel,#personal-preferences-panel'))
      observer.observe(node,{attributeFilter:['hidden']});
  }
  function sync() {
    const on = enabled();
    if(!on){cancelAnimationFrame(cursorFrame);for(const anim of surfaces)anim.cancel();surfaces.clear();}
    const wrapper = on && fine.matches && (home ? window : modal?.open ? modal : null);
    if (wrapper && !stopScroll) stopScroll = scroll(wrapper);
    if (!wrapper && stopScroll) { stopScroll(); stopScroll=null; }
    if (!on || !fine.matches || root.dataset.surfaces==='opaque' || root.dataset.contrast==='strong') {
      reset(); pulse?.revert(); pulse=null;
    }
    if (on && home && !reveal) {
      reveal = gsap.context(() => {
        gsap.fromTo('.handle span', {scale:.88}, {scale:1, ease:'power2.out',
          scrollTrigger:{trigger:'#compare', start:'top 92%',end:'center 56%',scrub:.6}});
      });
    }
    if (!on && reveal) { reveal.revert(); reveal=null; }
  }
  if (modal) new MutationObserver(sync).observe(modal,{attributeFilter:['open']});
  new MutationObserver(sync).observe(root,{attributeFilter:['data-motion','data-surfaces','data-contrast']});
  if (home) new MutationObserver(sync).observe(document.body,{attributeFilter:['class']});
  reduced.addEventListener('change',sync);
  fine.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  root.dataset.response = 'ready';
  sync();
})();
