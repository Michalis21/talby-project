'use strict';
const test = require('node:test'); const assert = require('node:assert');
const G = require('../src/ui/liquid-glass/liquid-glass.js');
test('map is neutral in the flat interior and displaces at the rim', () => {
  const w = 120, h = 60, d = G.displacementData(w, h, 30, 14);
  const at = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1]]; };
  assert.deepStrictEqual(at(60, 30), [128, 128]);
  const [r] = at(2, 30); assert.ok(r > 128, 'left rim pushes inward (+x)');
  const [, g] = at(60, 2); assert.ok(g > 128, 'top rim pushes inward (+y)');
  assert.strictEqual(d[3], 255);
});
test('profile is monotonic 0..1', () => {
  assert.strictEqual(G.profile(0), 0); assert.strictEqual(G.profile(1), 1);
  assert.ok(G.profile(.5) > G.profile(.2));
});
test('no refraction without a document or when users want opacity', () => {
  assert.strictEqual(G.shouldRefract({ document: null, window: null }), false);
  const doc = { documentElement: { dataset: { surfaces: 'opaque' } } };
  const win = { matchMedia: () => ({ matches: false }), CSS: { supports: () => true }, navigator: { userAgent: 'Chrome/150' } };
  assert.strictEqual(G.shouldRefract({ document: doc, window: win }), false);
  doc.documentElement.dataset = {};
  assert.strictEqual(G.shouldRefract({ document: doc, window: win }), true);
  win.matchMedia = (q) => ({ matches: /reduced-transparency/.test(q) });
  assert.strictEqual(G.shouldRefract({ document: doc, window: win }), false);
});
