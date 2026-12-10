'use strict';
// Bring memory from another assistant (Claude, ChatGPT, Gemini, Copilot, ...).
// One universal prompt asks the other assistant for a plain list. The parser below is
// deliberately forgiving: it accepts the requested "Category | fact" lines, but also
// "Category: fact", markdown headings with bullets, numbered lists and plain sentences,
// because assistants rarely follow a format exactly. Sensitive details are dropped
// before review, repeats are merged, and nothing is saved until the person approves it.

const exportPrompt = `I'm moving to a new assistant called Talby and want it to know me the way you do. Using your saved memory and our past conversations, list what you know about me.

Rules:
- One fact per line, written as: Category | fact
- Categories: About, Work, Projects, Interests, Goals, Preferences, Style, Tools
- Keep each fact short (under 25 words) and in plain words, for example: Work | Teaches secondary-school physics.
- If you know them, also add: Language | the language I like answers in   and   Answers | concise, balanced or detailed
- Only include things I have told you or that are in your memory. Do not guess.
- Leave out passwords, account or ID numbers, card details, exact addresses, phone numbers, health details, religion, politics, sexuality, and private details about other people.
- Reply with only the lines, inside one code block, with no introduction.`;

const CATEGORIES = ['About', 'Work', 'Projects', 'Interests', 'Goals', 'Preferences', 'Style', 'Tools'];
const SYNONYMS = new Map(Object.entries({
  about:'About', personal:'About', background:'About', bio:'About', 'about me':'About', identity:'About', location:'About', education:'About', family:'About',
  work:'Work', job:'Work', career:'Work', profession:'Work', occupation:'Work', role:'Work', business:'Work', company:'Work', school:'Work', study:'Work', studies:'Work',
  projects:'Projects', project:'Projects', 'current projects':'Projects',
  interests:'Interests', interest:'Interests', hobbies:'Interests', hobby:'Interests', likes:'Interests', passions:'Interests',
  goals:'Goals', goal:'Goals', aims:'Goals', plans:'Goals', learning:'Goals',
  preferences:'Preferences', preference:'Preferences', prefs:'Preferences', 'general preferences':'Preferences',
  style:'Style', 'communication style':'Style', communication:'Style', 'writing style':'Style', tone:'Style', 'response style':'Style', 'answer style':'Style',
  tools:'Tools', software:'Tools', apps:'Tools', devices:'Tools', 'tech stack':'Tools', stack:'Tools', setup:'Tools'
}));
const LANGUAGES = {english:'en', greek:'el'};

// Kept out of Talby's memory even if pasted: credentials, identifiers, contact and
// location details, and special-category data (GDPR art. 9).
const SENSITIVE = [
  [/\b(?:password|passcode|pin code|api key|secret key|token|seed phrase|recovery phrase)\b/i, 'credential'],
  [/\b(?:iban|account number|card number|credit card|debit card|cvv|sort code|routing number|social security|ssn|passport|national id|tax id|afm|amka|driver'?s licen[cs]e number)\b/i, 'identifier'],
  [/\b\d(?:[ -]?\d){11,18}\b/, 'identifier'],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, 'contact'],
  [/(?:\+\d{1,3}[ -]?)?(?:\(?\d{2,4}\)?[ -]?){2,4}\d{3,4}\b/, 'contact'],
  [/\b\d{1,5}\s+[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)*\s+(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|odos)\b/i, 'address'],
  [/\b(?:diagnos\w*|disorder|disease|illness|medication|medicine|therapy|therapist|depress\w*|anxiety|adhd|autis\w*|pregnan\w*|cancer|diabet\w*|hiv|surgery|mental health|psychiatr\w*)\b/i, 'health'],
  [/\b(?:religion|religious|christian|muslim|jewish|hindu|buddhist|atheist|orthodox church|politic\w*|votes? for|left-wing|right-wing|conservative party|labour party|democrat|republican)\b/i, 'beliefs'],
  [/\b(?:sexual\w*|gay|lesbian|bisexual|transgender|queer|ethnic\w*|race|racial)\b/i, 'personal'],
  [/\b(?:born on|date of birth|birthday is)\b.*\d/i, 'identifier']
];

const apps = new Map(['Chrome', 'Spotify', 'Calculator', 'Notepad'].map(app => [app.toLowerCase(), app]));
const MAX_FACT = 200;
const CHATTER = /^(?:sure|okay|ok|certainly|of course|absolutely|here(?:'s| is| are)|below is|based on|let me know|i hope|hope this|feel free|note:|i don't have|i do not have|as an ai|these are|this is what)\b|:\s*$/i;

function clean(text) {
  return String(text || '').replace(/[\x00-\x08\x0b-\x1f‪-‮⁦-⁩]/gu, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
}
function category(name) {
  const key = clean(name).toLowerCase().replace(/[:#*]/g, '').trim();
  if (SYNONYMS.has(key)) return SYNONYMS.get(key);
  const hit = CATEGORIES.find(c => c.toLowerCase() === key);
  return hit || null;
}
function sensitive(text) {
  for (const [pattern, reason] of SENSITIVE) if (pattern.test(text)) return reason;
  return null;
}
function words(text) { return clean(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2); }
function similar(a, b) {
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return clean(a).toLowerCase() === clean(b).toLowerCase();
  let shared = 0; for (const w of x) if (y.has(w)) shared++;
  return shared / Math.max(x.size, y.size) >= 0.8;
}

function routine(value, actions) {
  if (value.length < 3 || value.length > 60) return null;
  const steps = actions.split(/\s+and\s+/i);
  if (steps.length > 6) return null;
  const commands = [];
  for (const step of steps) {
    const target = /^open (chrome|spotify|calculator|notepad)$/i.exec(step);
    const timer = /^set a timer for ([1-9]\d{0,2}) minutes?$/i.exec(step);
    if (target) commands.push('Open ' + apps.get(target[1].toLowerCase()));
    else if (timer) commands.push('Set a timer for ' + timer[1] + ' minutes');
    else return null;
  }
  return {name:value, commands:commands.join(' and '), label:value + ' → ' + commands.join(' → ')};
}

// One line, optionally under a heading's category. Returns an item, {skip:reason} or null.
function parseLine(line, heading = null) {
  if (typeof line !== 'string' || line.length > 500) return null;
  let text = line.trim().replace(/^(?:[-*•▪◦]|\d{1,2}[.)])\s+/, '');
  if (!text) return null;
  const parts = text.split('|').map(clean);
  if (parts.length === 3 && /^routine$/i.test(parts[0])) return routine(parts[1], parts[2]);
  if (parts.length > 2) return null;
  let kind = null, value = clean(text);
  if (parts.length === 2) { kind = parts[0]; value = parts[1]; }
  else {
    const colon = /^\**([\p{L} ]{2,30}?)\**\s*[:–—-]\s+(.+)$/u.exec(clean(text));
    if (colon && (category(colon[1]) || /^(language|answers?|answer length|response length)$/i.test(colon[1]))) { kind = colon[1]; value = colon[2]; }
  }
  if (kind && /^language$/i.test(kind)) {
    const code = LANGUAGES[value.toLowerCase().replace(/[.]$/, '')];
    return code ? {key:'language', value:code, label:'Answer language · ' + (code === 'el' ? 'Greek' : 'English')} : null;
  }
  if (kind && /^(answers?|answer length|response length)$/i.test(kind)) {
    const length = /\b(concise|balanced|detailed)\b/i.exec(value)?.[1]?.toLowerCase();
    return length ? {key:'responseLength', value:length, label:'Answer length · ' + length[0].toUpperCase() + length.slice(1)} : null;
  }
  const group = (kind && category(kind)) || heading || (kind ? null : 'About');
  if (!group) return null;
  value = value.replace(/^(?:the )?user(?:'s)?\s+/i, m => /'s/.test(m) ? 'Their ' : '').replace(/\s+/g, ' ').trim();
  if (value.length < 4 || words(value).length < 1) return null;
  if (value.length > MAX_FACT) value = value.slice(0, MAX_FACT - 1).replace(/\s+\S*$/, '') + '…';
  const reason = sensitive(value);
  if (reason) return {skip:reason};
  return {fact:true, category:group, text:value[0].toUpperCase() + value.slice(1), label:group + ' · ' + value};
}

function isHeading(line) {
  const text = clean(line.replace(/^#{1,6}\s*/, '')).replace(/:$/, '');
  if (!/^#{1,6}\s|:\s*$|^\*\*[^*]+\*\*:?\s*$/.test(line.trim()) && !/^[\p{L} ]{3,30}:$/u.test(line.trim())) return null;
  return category(text);
}

// Whole reply → review items. existing: facts already saved, so repeats are flagged.
function parseReply(text, existing = []) {
  const items = [], skipped = {sensitive:0, duplicate:0, unsupported:0};
  let heading = null;
  let lines = String(text || '').split(/\r?\n/);
  // Assistants wrap the list in chat ("Sure! Here's..."). When the reply has a code
  // block, only its contents are read.
  if (lines.filter(l => l.trim().startsWith('```')).length >= 2) {
    let inside = false; lines = lines.filter(l => { if (l.trim().startsWith('```')) { inside = !inside; return false; } return inside; });
  }
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('```')) continue;
    if (CHATTER.test(line)) { skipped.unsupported++; continue; }
    const head = isHeading(line);
    if (head) { heading = head; continue; }
    if (/^#{1,6}\s/.test(line)) { heading = null; continue; }
    let item; try { item = parseLine(line, heading); } catch { item = null; }
    if (!item) { skipped.unsupported++; continue; }
    if (item.skip) { skipped.sensitive++; continue; }
    const seenBefore = item.fact
      ? existing.some(f => similar(f.text, item.text)) || items.some(i => i.fact && similar(i.text, item.text))
      : items.some(i => (i.key && i.key === item.key) || (i.name && i.name.toLowerCase() === String(item.name).toLowerCase()));
    if (seenBefore) { skipped.duplicate++; continue; }
    items.push({...item, line});
  }
  return {items: items.slice(0, 60), skipped};
}

module.exports = {exportPrompt, parseLine, parseReply, sensitive, similar, CATEGORIES, MAX_FACT};
