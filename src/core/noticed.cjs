'use strict';
// Talby notices a habit and offers to do it for you (CAT-A646): you open an app and then ask for the same thing
// within two minutes, on three different days. It offers once, in the exact words that make the rule, and only words
// the rule reader already understands. Only the app and your short command are kept, on this PC.
const { parseIntent, appNames } = require('./intent.cjs');
const { parseRule } = require('./rules.cjs');
const SOON_MS = 2 * 60000, DAYS = 3, MOST = 40;
const day = (t) => new Date(t).toDateString();
const clean = (kept) => (Array.isArray(kept) ? kept : []).filter((p) => p && typeof p.app === 'string' && typeof p.words === 'string' && p.words.length <= 60 && Array.isArray(p.days)).slice(-MOST);
function createNoticer({ now = () => Date.now() } = {}) {
  let last = null;
  return function note(kept, text) {
    const words = String(text || '').trim().replace(/[.!?]+$/, ''), step = words.length <= 60 ? parseIntent(words) : null, opened = last;
    last = step?.type === 'app' && appNames[step.target] ? { app: appNames[step.target], at: now() } : null;
    if (!opened || now() - opened.at > SOON_MS || !['system', 'media', 'app'].includes(step?.type)) return null;
    const said = words.charAt(0).toLowerCase() + words.slice(1), rule = `When I open ${opened.app}, ${said}`;
    if (parseRule(rule, parseIntent)?.op !== 'add') return null;
    const list = clean(kept), found = list.find((p) => p.app === opened.app && p.words.toLowerCase() === said.toLowerCase()) || { app: opened.app, words: said, days: [] };
    if (found.told || found.days.includes(day(now()))) return null;
    const next = { ...found, days: [...found.days, day(now())].slice(-DAYS) };
    const offer = next.days.length >= DAYS;
    if (offer) next.told = true;
    return { kept: [...list.filter((p) => p !== found), next].slice(-MOST), offer: offer ? `I’ve seen you do this after opening ${opened.app} on three days. Say “${rule}” and I’ll do it for you.` : '' };
  };
}
module.exports = { createNoticer, clean };
