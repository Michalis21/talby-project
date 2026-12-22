'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {bmp}=require('../src/core/bmp.cjs');
const {readsScreen,ocrScript}=require('../src/core/screen-text.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('a picture is written as a plain bitmap, rows from the top',()=>{
  const pixels=Buffer.from([1,2,3,255,4,5,6,255,7,8,9,255,10,11,12,255,13,14,15,255,16,17,18,255]),file=bmp(pixels,{width:3,height:2});
  assert.equal(file.toString('latin1',0,2),'BM');assert.equal(file.readUInt32LE(2),file.length);assert.equal(file.readUInt32LE(10),54);
  assert.deepEqual([file.readUInt32LE(14),file.readInt32LE(18),file.readInt32LE(22),file.readUInt16LE(26),file.readUInt16LE(28),file.readUInt32LE(30),file.readUInt32LE(34)],[40,3,-2,1,32,0,24]);
  assert.deepEqual(file.subarray(54),pixels);
  assert.throws(()=>bmp(pixels,{width:4,height:2}),/incomplete/);assert.throws(()=>bmp(Buffer.alloc(0),{width:0,height:0}),/incomplete/);
});
test('the reader wakes for requests that read the screen, and for nothing else',()=>{
  const wakes=text=>readsScreen(interpretRequest(text,{messages:[]}));
  for(const t of ['click Save','right click the report',"what's on my screen",'explain this error','is there an error on my screen'])assert.equal(wakes(t),true,t);
  for(const t of ['open Notepad','set a timer for ten minutes','search YouTube for cats','what is the weather in Athens'])assert.equal(wakes(t),false,t);
});
test('a spare that loads something first still runs the next script, also when loading fails',()=>{
  const {WarmPowerShell,BOOTSTRAP}=require(require('node:fs').readdirSync(__dirname+'/../src/core').filter(f=>/warm/.test(f)&&/powershell/i.test(f)).map(f=>'../src/core/'+f)[0]);
  let started='';const spawnProcess=(_binary,args)=>{started=Buffer.from(args.at(-1),'base64').toString('utf16le');const child=new EventEmitter();child.stdin=new EventEmitter();child.stdin.end=()=>{};child.kill=()=>{};child.stdout=new EventEmitter();child.stderr=new EventEmitter();return child;};
  const spare=new WarmPowerShell({binary:'ps.exe',platform:'win32',spawnProcess,prelude:'LOAD-IT'});spare.warm();spare.close();
  assert.match(started,/^try\{\n\. \{\nLOAD-IT\n\}\n\}catch\{\}\n/);assert.ok(started.endsWith(BOOTSTRAP));
  const plain=new WarmPowerShell({binary:'ps.exe',platform:'win32',spawnProcess});plain.warm();plain.close();assert.equal(started,BOOTSTRAP);
  assert.match(ocrScript(['C:\\a.bmp']),/TryCreateFromUserProfileLanguages[\s\S]*no_language[\s\S]*RecognizeAsync\(\$bitmap\)/);
});
