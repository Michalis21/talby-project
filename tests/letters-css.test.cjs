'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const ui=f=>fs.readFileSync(path.join(__dirname,'..','src','ui',f),'utf8');
test('personalization letters carry their glyph for the outline echo and respect reduced motion and high contrast',()=>{
  assert.match(ui('onboarding.js'),/class="onboard-letter" aria-hidden="true" data-letter="\$\{letters\[step\]\}"/);
  const css=ui('letters.css');assert.match(css,/content:attr\(data-letter\)/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/forced-colors:active/);
  const links=[...ui('index.html').matchAll(/href="([\w-]+\.css)"/g)].map(m=>m[1]);assert.deepEqual(links.slice(-8),['window.css','letters.css','calm.css','intro.css','glow.css','living-glass.css','personal-polish.css','panels.css']); // calm.css (layout + night), intro.css (first run), glow.css (the light) and the glass polish come last and never touch the letters
});
