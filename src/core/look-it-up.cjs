'use strict';
// Talby's own answer to "what is…" and "who is…" when there is no AI on this PC: the opening lines of the Wikipedia
// article, with its link. No account, no download, nothing made up (CAT-A466). It answers only when the article found
// is clearly about what was asked, and never for anything personal.
const { findSources } = require('./research.cjs');
const ASKS = /^(?:(?:what|who)(?:'s| is| are| was| were)|what(?:'s| is) meant by|tell me about)\s+(?:an? |the )?(.{2,60}?)[?.!]*$/i;
// "Where is …" and "when was … born, built or founded" are answered by the same opening lines.
const WHERE_WHEN = /^(?:where(?:'s| is| are)|when (?:was|were))\s+(?:an? |the )?(.{2,60}?)(?: (?:born|built|founded|invented|made|established|created))?[?.!]*$/i;
const PERSONAL = /\b(?:my|mine|our|i|me|we|you|your|his|her|their|this|that|these|those|today|tonight|tomorrow|now|time|date|weather|best|better|difference|wrong)\b/i;
function topicOf(text) {
  const said = String(text || '').trim(), topic = (ASKS.exec(said) || WHERE_WHEN.exec(said))?.[1]?.trim();
  return topic && topic.split(/\s+/).length <= 6 && !PERSONAL.test(topic) && !/\d\s*[-+*/x]\s*\d/.test(topic) ? topic : '';
}
const words = (s) => String(s).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !['a', 'an', 'the', 'of'].includes(w)).map((w) => w.replace(/ies$/, 'y').replace(/(o|ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1'));
// Every word of the question is in the title, and the title adds at most one of its own ("Eiffel Tower", not "Mercury poisoning").
function about(topic, title) {
  const asked = words(topic), named = words(title);
  return asked.length > 0 && asked.every((w) => named.includes(w)) && named.length <= asked.length + (asked.length > 1 ? 1 : 0);
}
async function lookItUp(topic, { fetch, signal }) {
  const found = (await findSources(topic, { fetch, signal, limit: 3, chars: 700 })).find((s) => about(topic, s.title));
  if (!found) return null;
  // Two sentences, without breaking on initials such as "A. G. Bell".
  const lines = found.extract.split(/(?<=[a-z0-9)”"]{2}\.)\s+(?=[A-Z“"])/).slice(0, 2).join(' ');
  return `${lines}\n\nFrom Wikipedia: [${found.title}](${found.url})`;
}
module.exports = { topicOf, about, lookItUp };
