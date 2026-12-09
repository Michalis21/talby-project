'use strict';
// Settings are rebuilt from a whitelist when Talby starts, so a key written at run time but missing
// from that list silently disappears after a restart (found with "Forget" in What I know, 9 Dec).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('every settings key Talby writes at run time survives a restart',()=>{
  const src=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  const load=src.match(/db\.settings=\{\.\.\.defaults,([^\n]*)/);assert.ok(load,'settings load line');
  const defaultsLine=src.match(/const defaults=\{[^\n]*/)?.[0]||'';
  const written=new Set();for(const m of src.matchAll(/persistField\('settings',\{\.\.\.db\.settings,([^}]*)\}/g))for(const k of m[1].matchAll(/(?:^|,)\s*([A-Za-z_]\w*)\s*:/g))written.add(k[1]);
  for(const m of src.matchAll(/db\.settings\.([A-Za-z_]\w*)=(?!=)/g))written.add(m[1]);
  const missing=[...written].filter(k=>!new RegExp(`\\b${k}:`).test(load[1])&&!new RegExp(`\\b${k}:`).test(defaultsLine));
  assert.deepEqual(missing,[],'settings keys written at run time but dropped on restart: '+missing.join(', '));
});
