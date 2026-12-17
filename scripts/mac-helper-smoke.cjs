'use strict';
// Runs the real Swift helper through MacBridge on a Mac. Permission-gated actions (screenshot,
// OCR, clicks) may be refused on a runner with no granted permissions; that is reported, not hidden.
const os = require('node:os');
const path = require('node:path');
const { MacBridge } = require('../src/core/mac-bridge.cjs');
(async () => {
  const bridge = new MacBridge({ helperPath: process.argv[2] || undefined });
  const out = { available: bridge.available() };
  const step = async (name, fn) => { const t = Date.now(); try { out[name] = { ok: true, ms: Date.now() - t, value: await fn() }; } catch (e) { out[name] = { ok: false, ms: Date.now() - t, error: e.message }; } };
  await step('version', () => bridge.version());
  await step('foreground', () => bridge.foreground());
  const shot = path.join(os.tmpdir(), 'talby-mac-smoke.png');
  await step('screenshot', () => bridge.screenshot(shot));
  if (out.screenshot.ok) await step('ocr', async () => (await bridge.ocr(shot)).length);
  console.log(JSON.stringify(out, null, 2));
  bridge.close();
  process.exit(out.version.ok ? 0 : 1);
})();
