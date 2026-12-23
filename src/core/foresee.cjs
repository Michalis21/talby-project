'use strict';
// Where a request will go, said before it is sent: in the app under the box as you type, and on the website.
const DOES = { app: 'Opens an app', 'start-app': 'Looks for an app with that name', timer: 'Sets a timer', 'timer-list': 'Shows your timers', system: 'Changes or reads a PC setting', files: 'Looks in your files', clipboard: 'Reads your clipboard', window: 'Moves a window', 'spotify-media': 'Controls your music', media: 'Controls your music', task: 'Updates your task list', note: 'Saves a note', stopwatch: 'Runs a stopwatch', briefing: 'Gives your daily briefing' };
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
  return { kind: 'pc', title: 'Runs on your PC, no AI', note: DOES[type] || (type === 'plan' ? 'Several steps, one after another.' : 'Talby treats this as an action on your PC.') };
}
// The one quiet line under the box in the app.
const SHORT = { pc: 'Runs on this PC · no AI', net: 'Looks online · no AI', ai: 'A question for AI', ask: 'Talby will ask first' };
function foresee(intent, mode) {
  const { kind } = verdict(intent);
  // Sums, conversions and dates are answered here, before Enter (CAT-A460).
  if (intent?.type === 'calculation' && intent.result && !intent.error) return { place: 'answer', text: intent.result };
  if (intent?.type === 'blocked') return { place: 'idle', text: 'Talby can’t do this yet' };
  if (intent?.type === 'plan' && kind === 'net') return { place: 'cloud', text: 'Several steps, some online' };
  if (kind === 'ai' && mode === 'local') return { place: 'local', text: 'A question · stays on this PC' };
  return { place: kind === 'pc' ? 'local' : kind === 'net' ? 'cloud' : 'idle', text: SHORT[kind] };
}
module.exports = { verdict, foresee };
