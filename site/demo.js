'use strict';

const examples = {
  timer: {command: 'Set a timer for five minutes.', title: 'Focus timer'},
  split: {command: 'Split my screen between Calculator and Notepad.', title: 'Split screen'},
  chrome: {command: 'Read the shared page.', title: 'Read a Chrome page'}
};
const briefCommand = 'Create a weekly brief from Project.';
const duration = 5 * 60 * 1000;
const byId = id => document.getElementById(id);
const scene = document.querySelector('.scene');
const choices = document.querySelectorAll('[data-example]');
const run = byId('run-demo');
const toggle = byId('timer-toggle');
const digits = byId('timer-digits');
const dial = byId('dial-progress');
const allow = byId('demo-allow');
const deny = byId('demo-cancel');
const chromeControls = byId('chrome-controls');
const hero = document.querySelector('.hero');
const pillPlay = byId('pill-play');
const previewToggle = byId('preview-toggle');
const sceneStatus = byId('scene-status');
const trace = [...document.querySelectorAll('.demo-trace li')];
let motionPaused = false;
let touchedPreview = false;
let autoPreview = false;
let origin;
const quickMotion = () => motion.matches || motionPaused;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const choreography = window.TalbyChoreography.attach(scene,quickMotion);
const mobileMenu = document.querySelector('.mobile-menu');
let mode = 'timer';
let phaseTimeout;
let clock;
let deadline;
let remaining = duration;

mobileMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !mobileMenu.open) return;
  event.preventDefault();
  mobileMenu.open = false;
  mobileMenu.querySelector('summary').focus();
});
mobileMenu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
  mobileMenu.open = false;
  const target = document.getElementById(link.hash.slice(1));
  target?.focus({preventScroll: true});
}));

function phase(name, state, command, status) {
  scene.dataset.phase = name;
  byId('pill-state').textContent = state;
  byId('pill-command').textContent = command;
  sceneStatus.setAttribute('aria-live', autoPreview ? 'off' : 'polite');
  sceneStatus.textContent = status;
  const active = ({listening:0, acting:1, permission:1, done:2, paused:2, cancelled:2})[name] ?? -1;
  trace.forEach((step,index)=>{
    step.dataset.progress = index === active ? name : index < active ? 'complete' : 'waiting';
    if (index === active) step.setAttribute('aria-current','step');
    else step.removeAttribute('aria-current');
  });
  choreography.play(mode,name);
  for (const control of [run,pillPlay]) control.setAttribute('aria-disabled',String(['listening','acting','permission'].includes(name)));
}

function renderTimer(ms) {
  const seconds = Math.ceil(ms / 1000);
  const format = value => String(value).padStart(2, '0');
  digits.textContent = format(Math.floor(seconds / 60)) + ':' + format(seconds % 60);
  dial.style.strokeDashoffset = String(100 * (1 - seconds * 1000 / duration));
}

function stopClock() {
  clearInterval(clock);
  clock = undefined;
}

function updateClock() {
  remaining = Math.max(0, deadline - Date.now());
  renderTimer(remaining);
  if (remaining > 0) return;
  stopClock();
  toggle.hidden = true;
  if (document.activeElement === toggle) run.focus();
  phase('done', 'Timer finished', 'Focus complete', 'The five-minute demo timer finished.');
}

function startClock() {
  deadline = Date.now() + remaining;
  clock = setInterval(updateClock, 200);
  updateClock();
}

function selectExample(next) {
  clearTimeout(phaseTimeout);
  stopClock();
  mode = next;
  scene.dataset.mode = mode;
  choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice.dataset.example === mode)));
  byId('example-command').textContent = examples[mode].command;
  Object.keys(examples).forEach(id => { byId(id + '-scene').hidden = id !== mode; });
  remaining = duration;
  toggle.hidden = true;
  renderTimer(remaining);
  chromeControls.hidden = true;
  byId('chrome-title').textContent = 'Choose what Talby can read';
  byId('chrome-description').textContent = 'This preview uses an example page. Your real tabs stay private.';
  phase('ready', 'Ready for a command', 'Hey Talby', examples[mode].title + ' selected. Run the demo to begin.');
}

function executeExample() {
  if (mode === 'chrome') {
    byId('chrome-title').textContent = 'Share the example tab?';
    byId('chrome-description').textContent = 'The demo needs permission to read its sample page.';
    chromeControls.hidden = false;
    phase('permission', 'Permission needed', 'Share one example tab', 'Choose Allow or Cancel to continue.');
    if ([run,pillPlay].includes(document.activeElement)) deny.focus();
    return;
  }
  phase('acting', 'Taking action', examples[mode].title, mode === 'timer' ? 'Starting the timer…' : 'Arranging two example windows…');
  phaseTimeout = setTimeout(() => {
    if (mode === 'split') {
      phase('done', 'Action complete', 'Windows side by side', 'Calculator and Notepad are now side by side in the demo.');
      return;
    }
    phase('done', 'Action complete', 'Five-minute timer started', 'The countdown is running in your browser.');
    toggle.hidden = false;
    toggle.textContent = 'Pause timer';
    startClock();
  }, quickMotion() ? 0 : 420);
}

function answerPermission(approved) {
  if (scene.dataset.phase !== 'permission') return;
  chromeControls.hidden = true;
  byId('chrome-title').textContent = approved ? 'Keyboard shortcuts' : 'Tab access declined';
  byId('chrome-description').textContent = approved
    ? 'Example result: Ctrl + L focuses the address bar. Ctrl + T opens a new tab.'
    : 'The example page stays private. Run the demo again to reconsider.';
  phase(approved ? 'done' : 'cancelled', approved ? 'Action complete' : 'Action stopped',
    approved ? 'Example page read' : 'Tab stayed private',
    approved ? 'Read visible text from the example page.' : 'The example page was not read.');
  (origin || pillPlay).focus({preventScroll: true});
}

function takeControl() {
  touchedPreview = true;
  autoPreview = false;
}
choices.forEach(choice => choice.addEventListener('click', () => {
  takeControl();
  selectExample(choice.dataset.example);
}));
document.querySelectorAll('[data-preview]').forEach(link => link.addEventListener('click', () => {
  takeControl();
  selectExample(link.dataset.preview);
}));
function startExample() {
  if (run.getAttribute('aria-disabled') === 'true') return;
  selectExample(mode);
  phase('listening', 'Request received', examples[mode].command, 'Simulating a voice request…');
  phaseTimeout = setTimeout(executeExample, quickMotion() ? 0 : 580);
}
run.disabled = pillPlay.disabled = previewToggle.disabled = false;
for (const control of [run,pillPlay]) control.addEventListener('click', () => {
  if (autoPreview) selectExample(mode);
  takeControl();
  origin = control;
  startExample();
});
previewToggle.addEventListener('click', () => {
  motionPaused = !motionPaused;
  if (motionPaused) choreography.stop();
  hero.dataset.motionPaused = String(motionPaused);
  previewToggle.setAttribute('aria-pressed', String(motionPaused));
  previewToggle.setAttribute('aria-label',motionPaused ? 'Resume motion in the browser preview' : 'Stop motion in the browser preview');
  previewToggle.textContent = motionPaused ? 'Resume motion' : 'Pause motion';
  if (autoPreview && motionPaused) {
    takeControl();
    selectExample(mode);
  }
});
allow.addEventListener('click', () => answerPermission(true));
deny.addEventListener('click', () => answerPermission(false));
toggle.addEventListener('click', () => {
  takeControl();
  if (clock !== undefined) {
    updateClock();
    if (remaining === 0) return;
    stopClock();
    toggle.textContent = 'Resume timer';
    phase('paused', 'Timer paused', 'Focus timer paused', 'The demo timer is paused.');
  } else {
    toggle.textContent = 'Pause timer';
    phase('done', 'Timer resumed', 'Focus timer running', 'The demo timer is running.');
    startClock();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && clock !== undefined) updateClock();
});

if ('IntersectionObserver' in window) {
  let heroVisible = false;
  const updateAmbient = () => {
    hero.dataset.ambient = String(heroVisible && !document.hidden && !motion.matches);
  };
  const ambient = new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting;
    updateAmbient();
  });
  ambient.observe(hero);
  const intro = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    intro.disconnect();
    if (touchedPreview || document.hidden || quickMotion()) return;
    autoPreview = true;
    startExample();
    window.setTimeout(() => {
      if (!autoPreview) return;
      if (clock !== undefined) {
        updateClock();
        stopClock();
        toggle.textContent = 'Resume timer';
        phase('paused','Timer preview complete','Five-minute focus timer','The sample timer is paused. Resume it or try another action.');
      }
      autoPreview = false;
    }, 3600);
  }, {threshold: .6});
  intro.observe(scene);
  document.addEventListener('visibilitychange', updateAmbient);
  motion.addEventListener('change', () => {
    updateAmbient();
    if (motion.matches) choreography.stop();
    if (motion.matches && autoPreview) {takeControl();selectExample(mode);}
  });

  const reveal = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      if (!motion.matches && !entry.target.contains(document.activeElement)) {
        entry.target.classList.add('entered');
      }
      reveal.unobserve(entry.target);
    });
  }, {threshold: .16});
  document.querySelectorAll('[data-reveal]').forEach(element => reveal.observe(element));
}

document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const key = button.dataset.copy;
    const command = key === 'brief' ? briefCommand : examples[key].command;
    const status = button.nextElementSibling?.matches('.copy-feedback') ? button.nextElementSibling : byId('copy-status');
    try {
      await navigator.clipboard.writeText(command);
      status.textContent = 'Copied “' + command + '”' + (key === 'brief' ? ' Replace Project with your folder name.' : '');
    } catch {
      status.textContent = 'Copy this command manually: “' + command + '”';
    }
  });
});
