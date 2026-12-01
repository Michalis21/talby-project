'use strict';

(() => {
  const variants = [
    {name:'Clear', pace:1, lift:1, spread:1, light:1, curve:'cubic-bezier(.16,1,.3,1)'},
    {name:'Soft', pace:1.13, lift:.68, spread:.82, light:.7, curve:'cubic-bezier(.2,.82,.26,1)'},
    {name:'Crisp', pace:.82, lift:.84, spread:.9, light:1.1, curve:'cubic-bezier(.12,.9,.28,1)'},
    {name:'Long Arc', pace:1.19, lift:1.09, spread:1.18, light:.88, curve:'cubic-bezier(.19,.84,.24,1)'},
    {name:'Low Tide', pace:.98, lift:.59, spread:.76, light:.64, curve:'cubic-bezier(.22,.82,.36,1)'},
    {name:'Drift', pace:1.25, lift:.85, spread:1.05, light:.76, curve:'cubic-bezier(.21,.78,.3,1)'},
    {name:'Close', pace:.9, lift:.71, spread:.71, light:1.02, curve:'cubic-bezier(.14,.9,.3,1)'},
    {name:'Far', pace:1.11, lift:1.17, spread:1.28, light:.82, curve:'cubic-bezier(.18,.92,.26,1)'}
  ];
  const at = (selector,x,y,rotation,scale,ms,delay=0) => ({selector,x,y,rotation,scale,ms,delay});
  const turtle = '.pill-play .mascot';
  const sequences = {
    'timer:ready': [at('#timer-scene',0,12,-5,.93,390)],
    'timer:listening': [at(turtle,-3,4,-12,.9,380),at('.demo-pill',0,3,0,.975,290)],
    'timer:acting': [at('.timer-value',0,8,0,.91,390),at('#timer-scene',0,3,0,.97,370)],
    'timer:done': [at('.timer-value',0,0,0,.83,460),at('#timer-scene',0,0,4,.94,500)],
    'timer:paused': [at('.timer-value',0,-3,0,1.035,300)],
    'split:ready': [at('.calculator',-12,7,-4,.97,360),at('.notepad',12,7,4,.97,390,31)],
    'split:listening': [at(turtle,2,4,11,.9,355),at('.demo-pill',0,3,0,.975,275)],
    'split:acting': [at('.calculator',18,7,6,.94,340),at('.notepad',-18,7,-6,.94,340,30)],
    'split:done': [at('.calculator',41,2,8,.92,460),at('.notepad',-39,2,-8,.92,500,37)],
    'chrome:ready': [at('.chrome-card .mini-window',0,13,0,.96,350)],
    'chrome:listening': [at(turtle,-2,2,-9,.9,370),at('.demo-pill',0,3,0,.975,300)],
    'chrome:permission': [at('.chrome-card .mini-window',0,11,0,.98,370),at('#demo-allow',0,5,0,.98,300,55),at('#demo-cancel',0,5,0,.98,300,55)],
    'chrome:done': [at('.chrome-card .mini-window',0,7,0,.96,385),at(turtle,0,4,-6,.91,370)],
    'chrome:cancelled': [at('.chrome-card .mini-window',0,-5,0,1.025,320)]
  };

  const presets = Object.entries(sequences).flatMap(([cue,tracks],cueIndex) => variants.map((variation,index) => {
    const [mode,phase] = cue.split(':');
    const movements = tracks.map(track => {
      const transform = `translate3d(${(track.x*variation.spread).toFixed(2)}px,${(track.y*variation.lift).toFixed(2)}px,0) rotate(${(track.rotation*variation.lift).toFixed(2)}deg) scale(${track.scale.toFixed(3)})`;
      return {selector:track.selector, frames:[{transform,opacity:.74},{transform:'none',opacity:1}],
        options:{duration:Math.round(track.ms*variation.pace),delay:track.delay,easing:variation.curve,fill:'backwards'}};
    });
    if (!['ready','paused','cancelled'].includes(phase)) {
      const side = mode === 'split' ? 1 : -1;
      const sweep = Math.round(22 * variation.spread) * side;
      movements.push({selector:'.scene-light',frames:[
        {offset:0,opacity:0,transform:`translateX(${-sweep}%) scale(.96)`},
        {offset:.38,opacity:(phase==='permission'?.43:.65)*variation.light,transform:`translateX(${sweep/4}%) scale(1.03)`},
        {offset:1,opacity:0,transform:`translateX(${sweep}%) scale(1.12)`}
      ],options:{duration:Math.round((440+cueIndex*6)*variation.pace),easing:variation.curve}});
    }
    return {id:`${mode}.${phase}.${index+1}`,name:variation.name,mode,phase,movements};
  }));

  function attach(scene, reduced) {
    const counters = new Map();
    const active = new Set();
    const byCue = new Map(Object.keys(sequences).map(cue => [cue, presets.filter(item => `${item.mode}:${item.phase}` === cue)]));
    let visible = true;
    function stop() {
      for (const animation of active) animation.cancel();
      active.clear();
    }
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (!visible) stop();
      });
      observer.observe(scene);
    }
    document.addEventListener('visibilitychange',() => { if (document.hidden) stop(); });
    function play(mode,phase) {
      stop();
      if (!visible || document.hidden || reduced()) return;
      const cue = `${mode}:${phase}`;
      const choices = byCue.get(cue);
      if (!choices) return;
      const next = counters.get(cue) || 0;
      const preset = choices[next % choices.length];
      counters.set(cue,next+1);
      for (const movement of preset.movements) {
        const target = scene.querySelector(movement.selector);
        if (!target?.animate || target.closest('[hidden]')) continue;
        const animation = target.animate(movement.frames,movement.options);
        active.add(animation);
        animation.addEventListener('finish',() => active.delete(animation),{once:true});
      }
    }
    return {play,stop};
  }
  window.TalbyChoreography = {attach, presets};
})();
