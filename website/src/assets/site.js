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

  /* After the download click, the page says what happens next, right where the person is looking. */
  var get = document.getElementById('get-talby'), next = document.getElementById('dl-next');
  if (get && next) get.addEventListener('click', function () { next.hidden = false; });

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
    var i = 0, timers = [], playing = !still, visible = false, tick = 0;
    var picks = document.querySelector('.requests');
    var line = document.getElementById('demo-line');
    var chosen = false;
    var result = document.getElementById('sample-result');
    var request = document.querySelector('.traveller .request');
    if (request) {
      request.disabled = false;
      request.addEventListener('click', function () {
        i = (i+1) % script.length;
        chosen = true;
        run();
      });
    }
    function selectStep(step) {
      if (!picks) return;
      var index = script.indexOf(step);
      picks.hidden = false;
      Array.from(picks.children).forEach(function (b,n) {
        b.setAttribute('aria-pressed', String(n===index));
      });
      if (request) request.setAttribute('aria-label',step.say+' — Show another request');
      line.textContent = '“' + step.say + '”';
      document.dispatchEvent(new CustomEvent('talby:scene',{detail:step}));
    }
    var clear = function () { timers.forEach(clearTimeout); timers = []; clearInterval(tick); };
    var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var setTrace = function (n) { ['heard', 'decided', 'done'].forEach(function (k, j) { trace[k].classList.toggle('on', j < n); }); };
    var setPill = function (state, small) { pill.setAttribute('data-state', state); label.textContent = small || ''; };
    function finish(step) {
      desk.setAttribute('data-phase', 'done');
      if (result && (chosen || !playing || still)) result.textContent = step.say + '. ' + step.answer;
      setPill('answer', step.where); text.textContent = step.answer; wave.set('idle'); wave.stop(); setTrace(3);
      if (step.scene === 'timer') {
        var left = 25 * 60; digits.textContent = '25:00';
        if (!still && playing && visible) tick = setInterval(function () { if (!left) {clearInterval(tick);return;} left--; digits.textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2); }, 1000);
      }
    }
    function run() {
      clear();
      var step = script[i % script.length];
      selectStep(step);
      trace.decided.lastChild.textContent = step.decided;
      desk.setAttribute('data-scene', step.scene);
      if (!playing || !visible || still) { finish(step); return; }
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
        later(function () { setTrace(2); later(function () { finish(step);
          if (chosen) { chosen = false; setPlaying(false); }
          else later(function () { i++; run(); }, 3800); }, 380); }, 420);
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
    playBtn.hidden = still; nextBtn.hidden = false;
    if (picks) picks.addEventListener('click', function (e) {
      var pick = e.target.closest('button[data-pick]');
      if (!pick) return;
      i = Number(pick.dataset.pick);
      chosen = !reduce.matches;
      setPlaying(chosen);
    });
    reduce.addEventListener('change', function () {
      still = reduce.matches; playBtn.hidden = still;
      if (still) { chosen = false; setPlaying(false); }
    });
    playBtn.addEventListener('click', function () { chosen = false; setPlaying(!playing); });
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
    function stopDictation() { dreset(); dwave.stop(); dict.classList.remove('playing'); outs.s3.classList.add('gone'); }
    function syncDictation() { if (reduce.matches || !dict.classList.contains('is-live')) stopDictation(); else dplay(); }
    whenVisible(dict, syncDictation, stopDictation);
    reduce.addEventListener('change',syncDictation);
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
    function syncRoute() {
      clearInterval(rt);
      if (!reduce.matches && route.classList.contains('is-live')) rt = setInterval(function () { r++; show(); }, 2600);
    }
    whenVisible(route,syncRoute,syncRoute);
    reduce.addEventListener('change',syncRoute);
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

// Pull the plug: the switch only marks which examples need a connection. It changes nothing else.
(() => {
  const section = document.querySelector('.plug'); if (!section) return;
  const button = section.querySelector('.plug-switch'), count = section.querySelector('.plug-count');
  const all = section.querySelectorAll('.plug-ask'), offline = section.querySelectorAll('.plug-ask[data-net="no"]').length;
  button.hidden = false;
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-checked') !== 'true';
    button.setAttribute('aria-checked', String(on));
    section.classList.toggle('unplugged', !on);
    count.textContent = on ? '' : `Internet off: ${offline} of these ${all.length} still work.`;
  });
})();

// Type what you would say: the router loads the first time the box is used, then answers as you press Check.
(() => {
  const form = document.querySelector('.try-form'), src = document.querySelector('script[data-router-src]')?.dataset.routerSrc;
  if (!form || !src) return;
  const input = form.querySelector('input'), out = document.querySelector('.try-out');
  let loading = null;
  const load = () => loading ||= new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => { loading = null; s.remove(); fail(new Error('load')); }; document.head.append(s); });
  form.hidden = false;
  input.addEventListener('focus', () => load().catch(() => {}), { once: true });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const words = input.value.trim() || input.placeholder;
    let title, note, kind = 'ask';
    try { await load(); ({ title, note, kind } = window.talbyVerdict(window.talbyRoute(words))); }
    catch { title = 'That didn\u2019t load'; note = 'Check your connection and press Check again.'; }
    const card = document.createElement('div'), b = document.createElement('b'), span = document.createElement('span');
    card.className = 'try-card'; card.dataset.kind = kind; b.textContent = title; span.textContent = note; card.append(b, span); out.replaceChildren(card);
  });
})();
