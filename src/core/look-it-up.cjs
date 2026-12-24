'use strict';
// Talby's own answer to "what is…" and "who is…" when there is no AI on this PC: the opening lines of the Wikipedia
// article, with its link. No account, no download, nothing made up (CAT-A466). It answers only when the article found
// is clearly about what was asked, and never for anything personal.
const { findSources } = require('./research.cjs');
const ASKS = /^(?:(?:what|who)(?:'s| is| are| was| were)|what(?:'s| is) meant by|tell me about)\s+(?:an? |the )?(.{2,60}?)[?.!]*$/i;
// "Where is …" and "when was … born, built or founded" are answered by the same opening lines.
const WHERE_WHEN = /^(?:where(?:'s| is| are)|when (?:was|were))\s+(?:an? |the )?(.{2,60}?)(?: (?:born|built|founded|invented|made|established|created))?[?.!]*$/i;
const PERSONAL = /\b(?:my|mine|our|i|me|we|you|your|his|her|their|this|that|these|those|today|tonight|tomorrow|now|time|date|weather|best|better|difference|wrong)\b/i;
// A question after one fact is answered with the sentence of the article that states it, quoted whole (CAT-A467):
// the proof is the answer, and no model writes it, so it cannot make up a number.
const METRES = /\d[\d,.]*[\s\u00a0-]?(?:m|km|metres?|meters?|kilometres?|kilometers?|ft|feet|miles?|mi)\b/i;
const FACTS = [
  { ask: /^how (?:tall|high) (?:is|are|was) (?:the )?(.+?)[?.!]*$|^what(?:'s| is) the (?:height|elevation) of (?:the )?(.+?)[?.!]*$/i, cue: /\b(?:tall|tallest|height|high|highest|elevation)\b/i, value: METRES },
  { ask: /^how (?:long|deep|wide) (?:is|are|was) (?:the )?(.+?)[?.!]*$|^what(?:'s| is) the (?:length|depth|width) of (?:the )?(.+?)[?.!]*$/i, cue: /\b(?:long|longest|length|deep|deepest|depth|wide|width)\b/i, value: METRES },
  { ask: /^how many people (?:live|are there) in (?:the )?(.+?)[?.!]*$|^what(?:'s| is) the population of (?:the )?(.+?)[?.!]*$/i, cue: /\b(?:population|inhabitants|residents|people|home to)\b/i, value: /\d{1,3}(?:,\d{3})+|\d[\d.]*\s(?:million|billion)/i },
  { ask: /^how (?:big|large) is (?:the )?(.+?)[?.!]*$|^what(?:'s| is) the (?:area|size) of (?:the )?(.+?)[?.!]*$/i, cue: /\b(?:area|covers|covering|size|largest|smallest)\b/i, value: /square (?:kilomet|mile)|km2|km²|sq mi|hectares|\bacres\b/i },
  { ask: /^what(?:'s| is) the capital (?:city )?of (?:the )?(.+?)[?.!]*$/i, cue: /\bcapital\b/i },
  { ask: /^what(?:'s| is) the currency of (?:the )?(.+?)[?.!]*$/i, cue: /\bcurrency\b/i },
  ...['invented invent(?:ed|or|ion)', 'wrote (?:written|wrote|author|novel by|play by|poem by)', 'painted (?:paint(?:ed|er|ing) (?:by)?|by (?:the )?(?:\\w+ )?(?:artist|painter))', 'discovered discover(?:ed|y|er)', 'composed compos(?:ed|er)'].map((row) => {
    const [verb, ...rest] = row.split(' ');
    return { ask: new RegExp(`^who ${verb} (?:the )?(.+?)[?.!]*$`, 'i'), cue: new RegExp(`\\b${rest.join(' ')}`, 'i'), value: /\bby\b|invent|discoverer|composer|author/i };
  }),
];
function factOf(text) {
  const said = String(text || '').trim();
  for (const fact of FACTS) { const m = fact.ask.exec(said); if (m) return { ...fact, topic: (m[1] || m[2]).trim() }; }
  return null;
}
const sentences = (s) => s.split(/(?<=[a-z0-9)”"]{2}\.)\s+(?=[A-Z“"])/);
const proofIn = (extract, fact) => sentences(extract).find((s) => fact.cue.test(s) && (!fact.value || fact.value.test(s))) || '';
function topicOf(text) {
  const said = String(text || '').trim(), topic = factOf(said)?.topic || (ASKS.exec(said) || WHERE_WHEN.exec(said))?.[1]?.trim();
  return topic && topic.split(/\s+/).length <= 6 && !PERSONAL.test(topic) && !/\d\s*[-+*/x]\s*\d/.test(topic) ? topic : '';
}
const words = (s) => String(s).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !['a', 'an', 'the', 'of'].includes(w)).map((w) => w.replace(/ies$/, 'y').replace(/(o|ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1'));
// Every word of the question is in the title, and the title adds at most one of its own ("Eiffel Tower", not "Mercury poisoning").
function about(topic, title) {
  const asked = words(topic), named = words(title);
  return asked.length > 0 && asked.every((w) => named.includes(w)) && named.length <= asked.length + (asked.length > 1 ? 1 : 0);
}
async function lookItUp(topic, { fetch, signal, ask = '' }) {
  const fact = factOf(ask);
  const found = (await findSources(topic, { fetch, signal, limit: 3, chars: fact ? 4000 : 700 })).find((s) => about(topic, s.title));
  if (!found) return null;
  if (fact) {
    const proof = proofIn(found.extract, fact);
    return proof ? `“${proof.trim()}”\n\nQuoted from Wikipedia: [${found.title}](${found.url})` : null;
  }
  // Two sentences, without breaking on initials such as "A. G. Bell".
  const lines = sentences(found.extract).slice(0, 2).join(' ');
  return `${lines}\n\nFrom Wikipedia: [${found.title}](${found.url})`;
}
module.exports = { topicOf, about, lookItUp, factOf };
