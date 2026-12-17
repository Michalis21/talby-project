'use strict';
// A maximized or full-screen Talby fills the screen instead of floating a capped card.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','src',f),'utf8');
test('main reports maximize, restore and full screen to the page',()=>{
  const main=read('main.cjs');for(const name of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])assert.ok(main.includes(`'${name}'`),name);
  assert.match(main,/send\('talby:window-state'/);
});
test('preload only accepts the three known states',()=>{assert.match(read('preload.cjs'),/\['normal','maximized','fullscreen'\]\.includes\(value\)/);});
test('window.css loads last and removes the frame cap when maximized',()=>{
  const html=read('ui/index.html');const links=[...html.matchAll(/href="([\w-]+\.css)"/g)].map(m=>m[1]);assert.ok(links.indexOf('window.css')>links.indexOf('tide.css'));
  const css=read('ui/window.css');assert.match(css,/data-window-state=maximized\] \.app-frame[\s\S]*max-width:none/);
});
