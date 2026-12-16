'use strict';
// Proof on a Mac: launch a fixture window with an "Archive now" button, click it by name through the
// helper (Accessibility API), and confirm the button's own handler ran. Exit 1 if it did not.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { MacBridge } = require('../src/core/mac-bridge.cjs');
const [helper, fixture] = process.argv.slice(2);
const marker = path.join(os.tmpdir(), 'talby-click-marker-' + process.pid);
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const child = spawn(fixture, [marker], { stdio: 'ignore' });
  const bridge = new MacBridge({ helperPath: helper });
  const out = { clicked: false };
  try {
    for (let i = 0; i < 100 && !fs.existsSync(marker + '.ready'); i++) await wait(100);
    out.ready = fs.existsSync(marker + '.ready');
    await wait(1500);
    out.foreground = (await bridge.foreground()).app;
    const t = Date.now();
    out.result = await bridge.clickFront('Archive now');
    out.ms = Date.now() - t;
    for (let i = 0; i < 30 && !fs.existsSync(marker); i++) await wait(100);
    out.clicked = fs.existsSync(marker);
    await bridge.type('Hello Talby');
    for (let i = 0; i < 30 && !(fs.existsSync(marker + '.text') && fs.readFileSync(marker + '.text', 'utf8').includes('Hello Talby')); i++) await wait(100);
    out.typed = fs.existsSync(marker + '.text') ? fs.readFileSync(marker + '.text', 'utf8') : null;
  } catch (e) { out.error = e.message; }
  bridge.close(); child.kill();
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.clicked && out.typed === 'Hello Talby' ? 0 : 1);
})();
