// Every example the home page tells visitors to say must be understood by the real Talby router.
// If the app stops understanding a phrase, or the page gains a phrase nobody has proven, this fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { interpretRequest } = require('../../src/core/request-routing.cjs');
const page = readFileSync(new URL('../src/pages/index.html', import.meta.url), 'utf8');

// Phrase on the page -> what the router must turn it into.
// 'ai' is only allowed where the page itself says the answer comes from AI (questions, Write mode, a connected window).
const EXPECTED = {
  'Open Calculator': { type: 'app', target: 'calculator' },
  'Set a timer for 25 minutes': { type: 'timer', seconds: 1500 },
  'Split my screen between Calculator and Notepad': { type: 'clarify', kind: 'desktop-split' }, // asks for window access first, as the card says
  'Play Marvins Room by Drake on Spotify': { type: 'spotify-find' },
  'Remind me to study at 6 PM': { type: 'timer' },
  'Give me my daily briefing': { type: 'briefing' },
  'Find my meeting notes': { type: 'files' },
  "What's currently copied?": { type: 'clipboard' },
  'Convert 12 inches to centimeters': { type: 'calculation' },
  'Research the history of the printing press': { type: 'research' },
  'What does this window say?': { type: 'ai' },
  'What is the capital of Greece?': { type: 'ai' },
  'Open Notepad and set a timer for ten minutes': { type: 'plan', steps: ['app', 'timer'] },
  'Open Spotify and set a timer for an hour': { type: 'plan', steps: ['app', 'timer'] },
};
// Examples shown inside Write mode or dictation, and Talby's own replies: the text is content, not a command.
const CONTENT_ONLY = new Set(['Reply that I can make Thursday at three', 'A friendly thank-you to the team for today', 'See you at seven, um, by the station', 'Notepad is open. Timer set for 10 minutes']);

const decode = (s) => s.replace(/&#39;|&rsquo;|’/g, "'").replace(/&amp;/g, '&');
const quoted = (re) => [...page.matchAll(re)].map((m) => decode(m[1]).replace(/[.]$/, ''));
const says = quoted(/<p class="say">“([^”]+)”<\/p>/g);
const youSay = quoted(/<span>You say<\/span>“([^”]+)”/g);
const stepQuotes = quoted(/<p class="keys">“([^”]+)”/g);

test('the page still shows the examples this test proves', () => {
  assert.ok(says.length >= 10 && youSay.length === 3 && stepQuotes.length >= 1, `found ${says.length} / ${youSay.length} / ${stepQuotes.length} examples`);
});

test('every example on the page is accounted for', () => {
  for (const s of [...says, ...youSay, ...stepQuotes]) {
    assert.ok(s in EXPECTED || CONTENT_ONLY.has(s), `“${s}” is on the page but not proven here: add it to EXPECTED`);
  }
});

test('the real router understands every example the way the page describes', () => {
  for (const [phrase, want] of Object.entries(EXPECTED)) {
    const got = interpretRequest(phrase);
    assert.equal(got.type, want.type, `${phrase} -> ${JSON.stringify(got)}`);
    if (want.target) assert.equal(got.target, want.target, phrase);
    if (want.seconds) assert.equal(got.seconds, want.seconds, phrase);
    if (want.kind) assert.equal(got.clarification?.kind, want.kind, phrase);
    if (want.steps) assert.deepEqual(got.steps.map((s) => s.type), want.steps, phrase);
  }
});

test('the multi-step examples on the page exist there', () => {
  for (const phrase of ['Open Notepad and set a timer for ten minutes', 'Open Spotify and set a timer for an hour']) assert.ok(page.includes(phrase), phrase);
});

test('every request shown as working offline is handled by the app without AI', () => {
  const offline = [...page.matchAll(/data-net="no"><b>“([^”]+)”/g)].map((m) => decode(m[1]));
  assert.equal(offline.length, 8);
  for (const phrase of offline) assert.ok(!['ai', 'research', 'weather'].includes(interpretRequest(phrase).type), `${phrase} -> ${JSON.stringify(interpretRequest(phrase))}`);
});

test('“Type what you’d say” answers in words that match what the router decided', () => {
  const { verdict } = require('../../src/core/foresee.cjs');
  const say = (text) => verdict(interpretRequest(text)).kind;
  assert.equal(say('Set a timer for 5 minutes'), 'pc');
  assert.equal(say('What is 18 percent of 240'), 'pc');
  assert.equal(say('What is the weather tomorrow?'), 'net');
  assert.equal(say('What is the capital of Greece?'), 'ai');
  assert.equal(say('Delete all my files'), 'ask');
});

test('shutting down and the Recycle Bin are described as the app really does them', () => {
  const { verdict } = require('../../src/core/foresee.cjs');
  assert.match(verdict(interpretRequest('Shut down my PC')).note, /say “Stop”/);
  assert.match(verdict(interpretRequest('Empty the recycle bin')).note, /never deletes/);
});
