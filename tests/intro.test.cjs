'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {normalizePresentation,themeSource}=require('../src/core/presentation.cjs');
const ui=f=>fs.readFileSync(path.join(__dirname,'..','src','ui',f),'utf8');
test('appearance follows Windows by default and maps to Electron theme sources',()=>{
  assert.equal(normalizePresentation().appearance,'system');
  assert.equal(themeSource('system'),'system');assert.equal(themeSource('light'),'light');assert.equal(themeSource('night'),'dark');assert.equal(themeSource(undefined),'system');
  assert.equal(normalizePresentation({appearance:'night'}).appearance,'night');
  assert.throws(()=>normalizePresentation({appearance:'neon'},{},true));
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  assert.doesNotMatch(main,/themeSource='dark'/,'the app must not force night on every user');
});
test('first run: recommended defaults, English-first languages, tone preview for every style, live first command',()=>{
  const js=ui('onboarding.js');
  assert.doesNotMatch(js,/\['el','Greek'\]/);
  for(const style of ['calm','warm','direct','analytical'])assert.match(js,new RegExp(`${style}:'[^']+'`),`preview for ${style}`);
  assert.match(js,/data-edit-step/);assert.match(js,/submitCommand/);assert.match(js,/Done in/);
  assert.doesNotMatch(js,/Calendar sync and email sending are not available yet/);
});
test('every new first-run text style grows with Display & accessibility text size',()=>{
  const css=ui('intro.css');
  const sizes=[...css.matchAll(/font-size:([^;}]+)/g)].map(m=>m[1]);
  assert.ok(sizes.length>10);
  for(const size of sizes)assert.ok(/var\(--refine-step|clamp\(/.test(size),`fixed font-size ${size}`);
  assert.match(css,/prefers-reduced-motion/);assert.match(css,/forced-colors:active/);assert.match(css,/prefers-color-scheme:dark/);
});
test('first run keeps an optional name, validated on both sides, and resumes with a welcome back',()=>{
  const o=require('../src/core/onboarding.cjs');
  let s=o.advance(o.initial(),{revision:0,step:1,name:'  Anna  Maria '});
  assert.equal(s.name,'Anna Maria');
  assert.throws(()=>o.advance(s,{revision:1,step:1,name:'<b>x</b>'}));
  assert.throws(()=>o.advance(s,{revision:1,step:1,name:'x'.repeat(41)}));
  const legacy={...o.initial()};delete legacy.name;assert.doesNotThrow(()=>o.validate(legacy));
  const js=ui('onboarding.js');
  assert.match(js,/What should I call you\?/);assert.match(js,/Welcome back\./);assert.match(js,/Step \$\{step\+1\} of/);assert.match(js,/Backspace/);
});
