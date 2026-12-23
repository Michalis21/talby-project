'use strict';
const { clockTime } = require('./clock.cjs');
// Where a request will go, said before it is sent: in the app under the box as you type, and on the website.
const DOES = { app: 'Opens an app', 'start-app': 'Looks for an app with that name', timer: 'Sets a timer', 'timer-list': 'Shows your timers', system: 'Changes or reads a PC setting', files: 'Looks in your files', clipboard: 'Reads your clipboard', window: 'Moves a window', 'spotify-media': 'Controls your music', media: 'Controls your music', task: 'Updates your task list', note: 'Saves a note', stopwatch: 'Runs a stopwatch', briefing: 'Gives your daily briefing' };
// What will happen, in words, when it can be said exactly (CAT-A464). Anything else keeps the general line.
const cap = (name) => String(name).replace(/\b[a-z]/g, (c) => c.toUpperCase());
const LEVELS = { 'volume-set': 'volume', 'brightness-set': 'brightness' };
const SYSTEM = { 'volume-up': 'Turns the volume up', 'volume-down': 'Turns the volume down', mute: 'Mutes the sound', unmute: 'Turns the sound back on', lock: 'Locks your PC' };
function outcome(intent, now) {
  const { type } = intent || {};
  if (type === 'timer' && intent.seconds > 0) {
    const due = now + intent.seconds * 1000, minute = Math.round(due / 60000) * 60000;
    // Within two seconds of a whole minute is that minute: “7am” must never read 06:59.
    const end = new Date(Math.abs(due - minute) < 2000 ? minute : due), day = end.toDateString() === new Date(now).toDateString() ? '' : end.toDateString() === new Date(now + 86400000).toDateString() ? ' tomorrow' : ' on ' + end.toLocaleDateString('en-GB', { weekday: 'long' });
    const label = String(intent.label || '').replace(/\s*\((?:tomorrow )?[\d:]+(?: ?[AP]M)?\)$/i, '');
    const what = !label || label === 'Alarm' ? 'Rings' : label === 'Focus session' ? 'Focus session ends' : 'Reminds you';
    return `${what} at ${clockTime(end)}${day}${what === 'Reminds you' ? `: ${label}` : ''}`;
  }
  if (type === 'app' && intent.target) return `Opens ${cap(intent.target)}`;
  if (type === 'website' && intent.url) return `Opens ${new URL(intent.url).hostname.replace(/^www\./, '')}`;
  if (type === 'system' && LEVELS[intent.control] && Number.isFinite(intent.level)) return `Sets ${LEVELS[intent.control]} to ${intent.level}%`;
  if (type === 'system') return SYSTEM[intent.control] || '';
  return '';
}
const ONLINE = new Set(['weather', 'research', 'define', 'search', 'website', 'address', 'spotify-find', 'news']);
const AI = new Set(['ai', 'writing']);
function verdict(intent) {
  const type = intent?.type;
  if (!type) return { kind: 'ai', title: 'A question for AI', note: 'Answered by the optional AI on your PC, or a free cloud AI you connect.' };
  if (type === 'blocked') return { kind: 'ask', title: 'Talby can’t do this yet', note: 'It says so instead of guessing.' };
  if (type === 'power' && (intent.op === 'shutdown' || intent.op === 'restart') && !intent.delay) return { kind: 'pc', title: 'Runs on your PC, no AI', note: 'It waits a few seconds first, so you can say “Stop”.' };
  if (type === 'recycle-bin') return { kind: 'pc', title: 'Runs on your PC, no AI', note: 'Opens the Recycle Bin. Talby never deletes files for you.' };
  if (AI.has(type)) return { kind: 'ai', title: 'A question for AI', note: 'Answered by the optional AI on your PC, or a free cloud AI you connect.' };
  if (ONLINE.has(type)) return { kind: 'net', title: 'Talby does this, with the internet', note: 'No AI needed to understand it.' };
  if (type === 'clarify') return { kind: 'ask', title: 'Talby asks you first', note: intent.clarification?.question || intent.question || intent.message || 'It needs one more detail or your permission.' };
  if (type === 'plan' && intent.steps?.some((step) => ONLINE.has(step.type) || AI.has(step.type))) return { kind: 'net', title: 'Several steps, some need the internet', note: 'The steps on your PC use no AI.' };
  if (type === 'calculation') return { kind: 'pc', title: 'Answered on your PC, no AI', note: intent.result || intent.error || '' };
  return { kind: 'pc', title: 'Runs on your PC, no AI', note: outcome(intent, Date.now()) || DOES[type] || (type === 'plan' ? 'Several steps, one after another.' : 'Talby treats this as an action on your PC.') };
}
// The one quiet line under the box in the app.
const SHORT = { pc: 'Runs on this PC · no AI', net: 'Looks online · no AI', ai: 'A question for AI', ask: 'Talby will ask first' };
function foresee(intent, mode, now = Date.now()) {
  const { kind } = verdict(intent);
  // Sums, conversions and dates are answered here, before Enter (CAT-A460).
  if (intent?.type === 'calculation' && intent.result && !intent.error) return { place: 'answer', text: intent.result };
  const will = outcome(intent, now);
  if (will) return { place: kind === 'net' ? 'cloud' : 'local', text: will, exact: true };
  if (intent?.type === 'blocked') return { place: 'idle', text: 'Talby can’t do this yet' };
  if (intent?.type === 'plan' && kind === 'net') return { place: 'cloud', text: 'Several steps, some online' };
  if (kind === 'ai' && mode === 'local') return { place: 'local', text: 'A question · stays on this PC' };
  return { place: kind === 'pc' ? 'local' : kind === 'net' ? 'cloud' : 'idle', text: SHORT[kind] };
}
module.exports = { verdict, foresee };
