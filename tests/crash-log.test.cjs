'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const crash=require('../src/core/crash-log.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const tmp=()=>path.join(fs.mkdtempSync(path.join(os.tmpdir(),'talby-crash-')),'crash-log.json');

test('a crash record keeps only Talby file names, never folders, user names or emails',()=>{
  const error=new Error('Cannot read C:\\Users\\maria\\Documents\\taxes.pdf for maria@example.com');
  error.stack=`Error: x\n    at run (C:\\Users\\maria\\AppData\\Local\\Talby\\resources\\app\\src\\main.cjs:120:7)\n    at /home/maria/talby/src/core/voice.cjs:44:2`;
  const e=crash.entry({where:'main',kind:'uncaught',error},{version:'1.0.0',now:1,home:'C:\\Users\\maria',username:'maria'});
  const all=JSON.stringify(e);
  assert.ok(!/maria/i.test(all),all);
  assert.deepEqual(e.stack,['at run (main.cjs:120:7)','at voice.cjs:44:2']);
});

test('records are capped at five, kept 30 days, and offered only once',()=>{
  let now=Date.parse('2026-12-01T10:00:00Z');const log=new crash.CrashLog(tmp(),{now:()=>now});
  for(let i=0;i<7;i++){log.record({where:'window',kind:'crashed',detail:'stop '+i},{version:'1'});now+=1000;}
  assert.equal(log.read().entries.length,crash.LIMIT);
  const fresh=log.takeNew();assert.equal(fresh.length,5);
  assert.equal(log.takeNew().length,0,'offered once');
  assert.match(crash.offerMessage(fresh),/^Talby’s window stopped unexpectedly .*\(5 times\)\. Nothing was sent anywhere\./);
  now+=31*86400000;assert.equal(log.read().entries.length,0,'expired after 30 days');
  log.clear();assert.equal(fs.existsSync(log.file),false);
});

test('no crash means no message, and a broken file is treated as empty',()=>{
  assert.equal(crash.offerMessage([]),null);
  const file=tmp();fs.writeFileSync(file,'{not json');
  assert.deepEqual(new crash.CrashLog(file).read(),{offeredAt:0,entries:[]});
});

test('the report reads as plain lines a person can check before sending',()=>{
  const text=crash.reportText([{at:Date.parse('2026-12-01T10:00:00Z'),version:'1.0.0',where:'helper',kind:'oom',message:'Out of memory',stack:['at run (main.cjs:1:1)']}]);
  assert.equal(text,'2026-12-01T10:00:00.000Z · Talby 1.0.0 · helper · oom\nOut of memory\n  at run (main.cjs:1:1)');
});

test('spoken crash-report asks route to their own local topics',()=>{
  for(const [said,topic] of [['Send the crash report','crash-send'],['email crash report.','crash-send'],['Show me the crash report','crash-show'],['Delete the crash reports','crash-delete'],['forget that crash log','crash-delete']])
    assert.deepEqual(parseIntent(said),{type:'help',topic},said);
  assert.equal(crash.parseCrashAsk('how do I report a crash in my game'),null);
});
