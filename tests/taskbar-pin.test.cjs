'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{taskbarPin}=require('../src/core/taskbar-pin.cjs');
const at=(names,extra={})=>taskbarPin({platform:'win32',appData:'C:\\p',readdir:()=>names,...extra}).pinned;
test('Talby knows whether it is pinned, and never guesses',()=>{
  assert.equal(at(['Google Chrome.lnk','Talby.lnk']),true);assert.equal(at(['Talby (2).lnk']),true);
  assert.equal(at(['Google Chrome.lnk','Talby notes.lnk']),false);
  assert.equal(at([],{readdir(){throw Object.assign(new Error('x'),{code:'ENOENT'});}}),false);
  assert.equal(at([],{readdir(){throw Object.assign(new Error('x'),{code:'EACCES'});}}),null);
  assert.equal(at(['Talby.lnk'],{platform:'darwin'}),null);assert.equal(at(['Talby.lnk'],{appData:''}),null);
});
test('the running app and its installed shortcuts share one taskbar identity',()=>{
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8'),build=require('../package.json').build;
  assert.ok(main.includes(`setAppUserModelId('${build.appId}')`));
});
