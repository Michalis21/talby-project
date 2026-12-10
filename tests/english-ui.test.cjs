'use strict';
// Talby's published interface is English-only. Greek speech is still understood
// (core parsers keep their Greek patterns), but nothing the UI renders may be Greek.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const UI=path.join(__dirname,'..','src','ui');
// Files that only parse replies (pill-glance) or mock the bridge in a browser preview (bridge.js) may match Greek input.
const PARSERS=new Set(['pill-glance.js','bridge.js']);
const GREEK=/[Ͱ-Ͽἀ-῿]/u;
test('no Greek text in any rendered UI file',()=>{
  const offenders=[];
  for(const name of fs.readdirSync(UI)){if(!/\.(?:html|js|css)$/.test(name)||PARSERS.has(name))continue;
    fs.readFileSync(path.join(UI,name),'utf8').split('\n').forEach((line,i)=>{if(GREEK.test(line))offenders.push(`${name}:${i+1}`);});}
  assert.deepEqual(offenders,[]);
});
test('the Commands dialog does not print the Greek example field',()=>{
  assert.doesNotMatch(fs.readFileSync(path.join(UI,'app.js'),'utf8'),/escapeHTML\(c\.greek\)/);
});
test('new profiles default to English speech and interface',()=>{
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  assert.match(main,/interfaceLanguage:'en',speechLanguages:\['en'\]/);
  assert.doesNotMatch(main,/\['el','en'\]\.includes\(value\.interfaceLanguage\)/);
});
