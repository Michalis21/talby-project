/* Talby website: small, dependency-free enhancements. Everything works without this file. */
(function () {
  'use strict';
  var doc = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Header border once the page scrolls */
  var header = document.querySelector('.header');
  if (header) {
    doc.classList.add('js-header');
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* Mobile menu: a real button with aria-expanded, Escape to close, focus returns */
  var toggle = document.querySelector('.menu-toggle');
  var panel = document.getElementById('menu-panel');
  if (toggle && panel) {
    var setOpen = function (open, focusBack) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      panel.hidden = !open;
      if (open) { var first = panel.querySelector('a'); if (first) first.focus(); }
      else if (focusBack) toggle.focus();
    };
    toggle.addEventListener('click', function () { setOpen(toggle.getAttribute('aria-expanded') !== 'true'); });
    panel.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') setOpen(false, true);
    });
    window.matchMedia('(min-width: 921px)').addEventListener('change', function (m) { if (m.matches) setOpen(false); });
  }

  /* Gentle arrival for content below the first screen only, so nothing visible ever flickers */
  if ('IntersectionObserver' in window && !reduce.matches) {
    var items = [].slice.call(document.querySelectorAll('[data-reveal]')).filter(function (el) {
      return el.getBoundingClientRect().top > window.innerHeight;
    });
    if (items.length) {
      doc.classList.add('js');
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -8% 0px' });
      items.forEach(function (el) { io.observe(el); });
      document.querySelectorAll('[data-reveal]').forEach(function (el) { if (items.indexOf(el) === -1) el.classList.add('in'); });
    }
  }

  /* Copy buttons (checksums, commands) */
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var src = document.getElementById(btn.getAttribute('data-copy'));
      if (!src || !navigator.clipboard) return;
      navigator.clipboard.writeText(src.textContent.trim()).then(function () {
        var old = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = old; }, 1800);
      }, function () { btn.textContent = 'Select and copy'; });
    });
  });

  /* ---------- Shared: run things only while they are on screen ---------- */
  var still = reduce.matches;
  function whenVisible(el, onShow, onHide) {
    if (!('IntersectionObserver' in window)) { onShow(); return; }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        el.classList.toggle('is-live', e.isIntersecting);
        if (e.isIntersecting) onShow(); else if (onHide) onHide();
      });
    }, { threshold: 0.15 }).observe(el);
  }

  /* A tiny procedural voice waveform for canvases (no audio is used) */
  function Wave(canvas, color) {
    var ctx = canvas.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.width, h = canvas.height, raf = 0, mode = 'idle', t = 0;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.scale(dpr, dpr);
    var level = 0, target = 0;
    function frame() {
      t += 1; ctx.clearRect(0, 0, w, h);
      // "Tide": three layered sine surfaces with a bright crest, shared with the app's voice visual
      if (mode === 'listening') { if (t % 9 === 0) target = 0.35 + Math.random() * 0.65; } else target = 0.18;
      level += (target - level) * 0.12;
      var mid = h * 0.58;
      for (var L = 2; L >= 0; L--) {
        var amp = level * (h * 0.36) * (1 - L * 0.28), freq = 0.055 + L * 0.018, speed = 0.07 + L * 0.03, ph = L * 1.7;
        ctx.beginPath(); ctx.moveTo(0, h);
        for (var x = 0; x <= w; x += 2) {
          var env = Math.sin((x / w) * Math.PI);
          ctx.lineTo(x, mid - env * amp * Math.sin(x * freq + t * speed + ph));
        }
        ctx.lineTo(w, h); ctx.closePath();
        ctx.globalAlpha = 0.16 + (2 - L) * 0.1; ctx.fillStyle = color; ctx.fill();
        if (L === 0) {
          ctx.beginPath();
          for (var x2 = 0; x2 <= w; x2 += 2) {
            var env2 = Math.sin((x2 / w) * Math.PI);
            var y = mid - env2 * amp * Math.sin(x2 * freq + t * speed + ph);
            if (x2 === 0) ctx.moveTo(x2, y); else ctx.lineTo(x2, y);
          }
          ctx.globalAlpha = 0.95; ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }
    return {
      set: function (m) { mode = m; if (still) { cancelAnimationFrame(raf); raf = 0; t = 40; frame(); cancelAnimationFrame(raf); return; } if (!raf) raf = requestAnimationFrame(frame); },
      stop: function () { cancelAnimationFrame(raf); raf = 0; }
    };
  }

  /* ---------- Hero: the living desktop ---------- */
  var desk = document.getElementById('desk');
  var pill = document.getElementById('demo-pill');
  if (desk && pill) {
    var label = pill.querySelector('.pill-label small');
    var text = pill.querySelector('.pill-text');
    var wave = Wave(pill.querySelector('.pill-wave'), '#3fd0b6');
    var playBtn = document.getElementById('demo-play');
    var nextBtn = document.getElementById('demo-next');
    var digits = document.getElementById('timer-digits');
    var trace = {};
    desk.querySelectorAll('.trace li').forEach(function (li) { trace[li.getAttribute('data-step')] = li; });
    var script = [
      { scene: 'timer', say: 'Set a timer for 25 minutes', answer: 'Timer set for 25 minutes.', where: 'Done on this PC', decided: 'Decided, no AI needed' },
      { scene: 'split', say: 'Split my screen between Calculator and Notepad', answer: 'Calculator is on the left and Notepad on the right.', where: 'Done on this PC', decided: 'Decided, no AI needed' },
      { scene: 'music', say: 'Play Marvins Room by Drake on Spotify', answer: 'Playing Marvins Room on Spotify.', where: 'Done on this PC', decided: 'Decided, no AI needed' },
      { scene: 'answer', say: 'What is the capital of Greece?', answer: 'Athens. It has been the capital since 1834.', where: 'Answered on this PC', decided: 'On-device AI' }
    ];
    var i = 1, timers = [], playing = !still, visible = false, tick = 0;
    var clear = function () { timers.forEach(clearTimeout); timers = []; clearInterval(tick); };
    var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var setTrace = function (n) { ['heard', 'decided', 'done'].forEach(function (k, j) { trace[k].classList.toggle('on', j < n); }); };
    var setPill = function (state, small) { pill.setAttribute('data-state', state); label.textContent = small || ''; };
    function finish(step) {
      desk.setAttribute('data-phase', 'done');
      setPill('answer', step.where); text.textContent = step.answer; wave.set('idle'); wave.stop(); setTrace(3);
      if (step.scene === 'timer') {
        var left = 25 * 60; digits.textContent = '25:00';
        if (!still) tick = setInterval(function () { left--; digits.textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2); }, 1000);
      }
    }
    function run() {
      clear();
      var step = script[i % script.length];
      trace.decided.lastChild.textContent = step.decided;
      desk.setAttribute('data-scene', step.scene);
      if (!playing || !visible) { finish(step); return; }
      desk.setAttribute('data-phase', 'idle'); setPill('idle'); text.textContent = ''; setTrace(0);
      later(function () {
        setPill('listening', 'Listening'); wave.set('listening');
        var words = step.say.split(' '), k = 0;
        (function addWord() {
          text.textContent = words.slice(0, ++k).join(' ');
          if (k < words.length) later(addWord, 170); else later(heard, 450);
        })();
      }, 700);
      function heard() {
        setTrace(1); setPill('working', step.decided === 'On-device AI' ? 'Thinking on this PC' : 'Working'); wave.set('working');
        later(function () { setTrace(2); later(function () { finish(step); later(function () { i++; run(); }, 3800); }, 380); }, 420);
      }
    }
    function setPlaying(p) {
      playing = p;
      playBtn.setAttribute('aria-pressed', String(!p));
      playBtn.querySelector('span').textContent = p ? 'Pause' : 'Play';
      playBtn.querySelector('.ico-pause').toggleAttribute('hidden', !p);
      playBtn.querySelector('.ico-play').toggleAttribute('hidden', p);
      run();
    }
    playBtn.hidden = false; nextBtn.hidden = false;
    playBtn.addEventListener('click', function () { setPlaying(!playing); });
    nextBtn.addEventListener('click', function () { i++; run(); });
    whenVisible(desk, function () { if (!visible) { visible = true; run(); } }, function () { visible = false; clear(); wave.stop(); });
    setPlaying(playing);
  }

  /* ---------- Dictation: messy speech in, clean text out ---------- */
  var dict = document.getElementById('dict-demo');
  if (dict && !still) {
    var toks = [].slice.call(dict.querySelectorAll('.tok'));
    var outs = { s1: dict.querySelector('.typed-text .s1'), s2: dict.querySelector('.typed-text .s2'), s3: dict.querySelector('.typed-text .s3') };
    var dwave = Wave(dict.querySelector('.dict-wave'), '#3fd0b6');
    var dt = [], dlater = function (f, ms) { dt.push(setTimeout(f, ms)); };
    function dreset() {
      dt.forEach(clearTimeout); dt = [];
      toks.forEach(function (t) { t.classList.remove('on'); });
      Object.keys(outs).forEach(function (k) { outs[k].classList.remove('on', 'erasing', 'gone'); });
    }
    function dplay() {
      dreset(); dict.classList.add('playing'); dwave.set('listening');
      var at = 300;
      toks.forEach(function (t) {
        dlater(function () {
          t.classList.add('on');
          if (t.textContent === 'Friday.') outs.s1.classList.add('on');
          if (t.textContent === 'screenshots.') outs.s2.classList.add('on');
          if (t.textContent === 'snacks.') outs.s3.classList.add('on');
          if (t.classList.contains('cmd')) {
            dlater(function () { outs.s3.classList.add('erasing'); }, 350);
            dlater(function () { outs.s3.classList.remove('on'); dwave.set('idle'); }, 1300);
          }
        }, at);
        at += t.classList.contains('filler') ? 380 : t.classList.contains('cmd') ? 600 : 230;
      });
      dlater(dplay, at + 4200);
    }
    whenVisible(dict, dplay, function () { dreset(); dwave.stop(); dict.classList.remove('playing'); outs.s3.classList.add('gone'); });
  }

  /* ---------- Mode cards: animate only while visible ---------- */
  var modes = document.querySelector('.modes');
  if (modes) whenVisible(modes, function () {});

  /* ---------- AI routing map ---------- */
  var route = document.getElementById('route');
  if (route) {
    var rtext = document.getElementById('route-text'), rtag = document.getElementById('route-tag');
    var routes = [
      ['“Open Notepad”', 'An action', '1'],
      ['“Summarise my notes from today”', 'Personal: stays on your PC', '2'],
      ['“How do vaccines train the immune system?”', 'Hard, general question', '3'],
      ['“Set a timer for ten minutes”', 'An action', '1']
    ];
    var r = 0, rt = 0;
    var show = function () { var x = routes[r % routes.length]; rtext.textContent = x[0]; rtag.textContent = x[1]; route.setAttribute('data-lane', x[2]); };
    show();
    if (!still) whenVisible(route, function () { clearInterval(rt); rt = setInterval(function () { r++; show(); }, 2600); }, function () { clearInterval(rt); });
  }

  /* ---------- Pointer spotlight ---------- */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest('.card, .pcard, .step');
      if (!c) return;
      var b = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - b.left) + 'px');
      c.style.setProperty('--my', (e.clientY - b.top) + 'px');
    }, { passive: true });
  }
})();

// The scenery is painted at pixel-art resolution on resize. Scrolling moves the planes.
;(()=>{
 const section=document.querySelector('.journey');
 if(!section)return;
 const $=s=>document.querySelector(s),field=$('.field'),layers=[...field.querySelectorAll('canvas')],end=$('.evening canvas'),traveller=$('.traveller'),pause=$('.freeze'),pref=matchMedia('(prefers-reduced-motion: reduce)');
 const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x)),slider=$('.slider input');
 function compare(){slider.parentElement.style.setProperty('--pct',slider.value+'%');slider.setAttribute('aria-valuetext',slider.value+'% original, '+(100-slider.value)+'% arranged')}
 slider.oninput=compare;compare();
 const reminder=$('.reminder'),example=$('#sample-reminder');
 reminder.onclick=()=>{example.hidden=!example.hidden;reminder.setAttribute('aria-expanded',String(!example.hidden));reminder.textContent=example.hidden?'Preview reminder':'Dismiss example'};

 let seed;
 const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
 function art(canvas,depth,dusk=false){
 const w=canvas.width=Math.ceil(canvas.clientWidth/(innerWidth<600?2:3)),h=canvas.height=Math.ceil(canvas.clientHeight/(innerWidth<600?2:3)),c=canvas.getContext('2d');
 if(!w||!h)return;
 seed=19+depth;
 const mark=(x,y,a,b,color)=>{c.fillStyle=color;c.fillRect(Math.floor(x),Math.floor(y),Math.ceil(a),Math.ceil(b))};
 function oval(x,y,r,col,aspect=.65){
 for(let j=-Math.floor(r*aspect);j<=r*aspect;j++){
 const z=Math.sqrt(Math.max(0,r*r-j*j/aspect**2));mark(x-z,y+j,2*z,1,col)
 }}
 function cloud(x,y,r){
 for(let j=-5;j<=5;j++){let size=(1-Math.abs(j)*.14)*r*(.7+rnd()*.6);
 oval(x+j*r*.46,y,size,'#faf8df');oval(x+j*r*.46,y-2,size*.94,'#fffef1')}
 mark(x-2.8*r,y,5.6*r,3,'#fffef1');mark(x-3.5*r,y+4,6*r,1,'#fffdf0')
 }
 function pine(x,y,r,p){
 mark(x-1,y-r*.6,2,r*.66,p[0]);
 for(let j=0;j<r*.8;j++){
 const b=(.09+j/r*.25)*r*(.74+.28*Math.sin(j/r*24))*(.8+rnd()*.3);
 mark(x-b,y-r+j,2*b,1,p[0]);mark(x-b,y-r+j,b*(.73+rnd()*.53),1,p[1])
 }}
 function tree(x,y,r){
 mark(x-r*.045,y-r*.64,r*.09,r*.66,'#4e5034');
 for(let i=0;i<38;i++){
 let a=rnd()*Math.PI*2,l=Math.sqrt(rnd()),dx=Math.cos(a)*r*l*.49,dy=Math.sin(a)*r*l*.39;
 let k=r*(.1+rnd()*.09),xx=x+dx,yy=y-r*.73+dy;
 oval(xx,yy,k,'#235b43',.92);oval(xx-1,yy-k*.23,k*.95,'#3f8149',.85);
 if(dy<r*.13){oval(xx-k*.22,yy-k*.55,k*.74,'#78aa42');oval(xx-k*.4,yy-k*.84,k*.42,'#a8c94e')}
 }}
 if(depth===0){cloud(.035*w,(w<260?.485:.39)*h,Math.min(25,w*.05));cloud(.977*w,(w<260?.49:.30)*h,Math.min(21,w*.054));cloud(.79*w,.54*h,w*.018);cloud(.26*w,.56*h,w*.012);

 }
 if(depth===1||dusk){
 const palettes=dusk?['#e6b29a','#c28e84','#94737b','#635e70']:['#b9d1b3','#9bc4ad','#72aa9d','#4d8c85'];
 palettes.forEach((v,j)=>{for(let x=0;x<w;x++){
 let t=x/w,y=h*(.61+j*.044-.16*Math.abs(t-.5)+.034*Math.cos(t*10-j*2.7)+.008*Math.sin(29*t+j*4)+.003*Math.sin(110*t+j));
 mark(x,y,1,h,v);if(j>1&&rnd()<.3)pine(x,y+3,rnd()*7,[v,v])
 }});
 }
 if(depth===2||dusk){
 for(let x=0;x<w;x++){
 const t=x/w,y=h*(.77+.037*Math.sin(t*7+.9)-.11*Math.abs(t-.5));
 mark(x,y,1,h,dusk?'#585867':'#689b4e');
 if(rnd()<.48)pine(x,y+4,6+Math.pow(Math.abs(t-.5)*2,2)*rnd()*h*.16,dusk?['#574f5b','#946865']:['#346e55','#52834f'])
 }
 for(let [t,r] of [[.055,.20],[.16,.093],[.865,.125],[.952,.22]]){
 if(w<245&&r<.15)continue;
 if(dusk)pine(w*t,h*.81,h*r,['#3d4452','#645462']);else tree(t*w,h*.802,Math.min(h*r,w*.165))
 }}
 if(depth===3||dusk){
 for(let x=0;x<w;x++){
 const t=x/w,y=h*(.785+.043*Math.cos(t*7-.31)+.002*Math.sin(x*3));
 mark(x,y,1,h,dusk?'#464353':'#76a844');mark(x,y,1,h*.036+rnd()*3,dusk?'#986a65':'#c4da61');
 for(let k=0;k<8;k++)mark(x,y+Math.pow(rnd(),2)*h*.19,1+rnd()*2,1,dusk?'#785866':rnd()<.5?'#b4cf59':'#679a42')
 }
 }
 if(depth===4||dusk){
 for(let x=0;x<w;x++){
 let y=h*(.94-.16*Math.abs(x/w-.5)+.021*Math.sin(x/w*12));
 mark(x,y,1,h,dusk?'#303b49':'#416f3a');
 for(let i=0;i<10;i++){let b=y+rnd()*(h-y),sz=rnd()*6;mark(x,b-sz,1,sz,dusk?'#41434c':rnd()<.5?'#679935':'#54863b');mark(x-1,b-sz,1,1,dusk?'#7b5858':'#94b838')}
 }
 for(let i=0;i<w*.78;i++){
 let x=rnd()*w,y=h*(.89-.11*Math.abs(x/w-.5)+rnd()*.18),r=rnd()<.86?1:2;
 if(Math.abs(x-w*.5)<19&&y<h*.91)continue;
 mark(x,y,1,4*r,dusk?'#353d42':'#356230');mark(x+1,y+2,1,1,'#98b944');
 let v=dusk?'#e69a72':['#fffef5','#ffd04a','#fff2c3','#ff9951','#fffceb'][Math.floor(rnd()*5)];
 mark(x-r,y,r*2+1,r,v);mark(x,y-r,r,2*r+1,v);mark(x,y,1,1,'#ffb945')
 }}
 }
 // Keep scrolling native. Only the decorative camera follows the input with inertia.
 const intro=$('.opening-copy'),depths=[.035,.10,.21,.39,.66];
 let paused=false,raf=0,px=0,pointer=0,focus=0,last=0;
 let visible=true,evening=false,dirty=true,progress=0,sunset=0;
 const moving=()=>!paused&&!pref.matches&&!document.hidden;
 const wind=(el,frames,duration)=>el.animate(frames,{duration,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});
 const winds=layers[0].animate?[
  wind(layers[0],[{translate:'-1.6% 0'},{translate:'1.6% 0'}],42000),
  wind(layers[4],[{translate:'-1px 0'},{translate:'2px 1px'}],4100)
 ]:[];
 function schedule(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
 function frame(now){
  raf=0;
  const h=field.offsetHeight;
  if(!h)return;
  if(dirty){
   progress=clamp(-section.getBoundingClientRect().top/h);
   sunset=clamp((innerHeight-end.getBoundingClientRect().top)/(innerHeight+end.clientHeight));
   dirty=false;
  }
  const elapsed=last?Math.min(64,now-last):16;
  last=now;
  const active=moving()&&visible;
  const target=active?smooth(progress):0;
  const cursor=active?pointer:0;
  focus=active?focus+(target-focus)*(1-Math.exp(-elapsed/132)):0;
  px=active?px+(cursor-px)*(1-Math.exp(-elapsed/205)):0;
  if(Math.abs(target-focus)<.00025)focus=target;
  if(Math.abs(cursor-px)<.001)px=cursor;
  // Contrast and hit targets follow the document, even on a large scroll jump.
  field.style.opacity=pref.matches?1:1-smooth((progress-.055)/.945);
  traveller.style.opacity=pref.matches?1:1-smooth((progress-.065)/.38);
  // Move copy out of frame at full contrast. Keyboard targets remain stationary.
  intro.style.transform=active&&!intro.matches(':focus-within')?'translateY('+(-smooth(progress/.6)*h*.06)+'px)':'none';
  layers.forEach((plane,i)=>{
   const z=depths[i];
   plane.style.transform='translate3d('+(-px*(i+1)*2.2)+'px,'+(-z*focus*h*.105)+'px,0) scale('+(1+focus*z)+')';
  });
  traveller.style.transform='translate(calc(-50% - '+(px*5)+'px),'+(-focus*h*.11)+'px) scale('+(1+focus*.20)+')';
  end.style.transform=evening&&moving()?'scale('+(1+.055*(1-smooth(sunset)))+')':'none';
  if(focus!==target||px!==cursor)schedule();else last=0;
 }
 function changed(){dirty=true;schedule()}
 new ResizeObserver(()=>{layers.forEach((canvas,i)=>art(canvas,i));changed()}).observe(field);
 new ResizeObserver(()=>{art(end,5,true);changed()}).observe(end);
 window.addEventListener('scroll',()=>{if(visible||evening)changed()},{passive:true});
 window.addEventListener('pointermove',ev=>{
  if(visible&&moving()&&ev.pointerType==='mouse'){pointer=ev.clientX/innerWidth-.5;schedule()}
 },{passive:true});
 document.documentElement.addEventListener('pointerleave',()=>{pointer=0;schedule()});
 intro.addEventListener('focusin',schedule);
 intro.addEventListener('focusout',schedule);
 function state(){
  const stop=!moving()||!visible;
  section.classList.toggle('stopped',stop);
  document.body.classList.toggle('stopped',paused||pref.matches);
  winds.forEach(a=>stop?a.pause():a.play());
  changed();
 }
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(entry.target===field)visible=entry.isIntersecting;
   if(entry.target===end)evening=entry.isIntersecting;
  }
  state();
 });
 observer.observe(field);observer.observe(end);
 pref.addEventListener('change',state);
 document.addEventListener('visibilitychange',state);
 pause.onclick=()=>{
  paused=!paused;
  pause.setAttribute('aria-pressed',String(paused));
  pause.setAttribute('aria-label',paused?'Resume landscape':'Pause landscape');
  pause.querySelector('path').setAttribute('d',paused?'M6 4L20 12L6 20Z':'M6 4h4v16H6zM14 4h4v16h-4z');
  state()
 };
 state();
})();
