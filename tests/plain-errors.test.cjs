'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {plainError,INSIDE,OFFLINE,CODES}=require('../src/core/plain-errors.cjs');
const root=path.join(__dirname,'..');
const INTERNAL=/\b(?:invalid|handoff|adapter|payload|endpoint|runtime|dispatch\w*|schema|manifest|identity|geometry|snapshot|evidence|bridge|integrity)\b/i,CODE=/\b[A-Z]\w*Error\b|\bE[A-Z]{4,}\b/;
test('no problem written anywhere in Talby reaches a person in programmer words',()=>{
  const found=new Map(),files=[...fs.readdirSync(path.join(root,'src/core')).filter(f=>f.endsWith('.cjs')).map(f=>'src/core/'+f),'src/main.cjs'];
  for(const file of files)for(const m of fs.readFileSync(path.join(root,file),'utf8').matchAll(/new (?:Type|Range)?Error\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g))found.set(m[2],file);
  assert.ok(found.size>900);
  // A template's own code is not text.
  const bad=[...found].map(([text,file])=>[file,plainError(text.replace(/\$\{[^}]*\}/g,'it').replace(/\\(.)/g,'$1'))]).filter(([,text])=>INTERNAL.test(text)||CODE.test(text));
  assert.deepEqual(bad,[]);
});
test('codes and paths from the computer become what happened',()=>{
  assert.equal(plainError(new Error("ENOENT: no such file or directory, open 'C:\\Users\\someone\\secret plan.txt'")),CODES.ENOENT);
  assert.equal(plainError("EPERM: operation not permitted, rename 'C:\\a b' -> 'C:\\c'"),CODES.EPERM);
  assert.equal(plainError('ENOSPC: no space left on device, write'),CODES.ENOSPC);
  assert.equal(plainError('getaddrinfo ENOTFOUND api.example.com'),OFFLINE);assert.equal(plainError('connect ECONNREFUSED 127.0.0.1:11434'),CODES.ECONNREFUSED);
  assert.equal(plainError('fetch failed'),OFFLINE);
  assert.equal(plainError("Talby couldn’t save your writing style. EBUSY: resource busy or locked, open 'C:\\x.json'"),'Talby couldn’t save your writing style. '+CODES.EBUSY);
});
test('a fault in the code never shows its insides',()=>{
  for(const raw of ["Cannot read properties of undefined (reading 'id')",'foo.bar is not a function','Unexpected token < in JSON at position 0','TypeError: x','Object has been destroyed','',undefined,null,{}])assert.equal(plainError(raw),INSIDE,String(raw));
});
test('words already written for people are left exactly as they are',()=>{
  for(const good of ['Notepad isn’t open.','Choose a timer between 1 second and 24 hours.','Task cancelled.','This action was stopped. Nothing changed.','Turn on Window access in Access & extensions.\n\nOr say “Open Notepad”.','Error rates fell in May.'])assert.equal(plainError(good),good);
});
test('an answer that could not be read never claims success or failure',()=>{
  assert.match(plainError('Windows returned an invalid window result.'),/can’t tell whether that worked\. Look before/);
  assert.match(plainError('Invalid result.evidence for this control.'),/won’t say it worked/);
});
test('“Check Talby”, which these lines suggest, is a real command',()=>{
  assert.ok(require('../src/core/self-check.cjs').parseSelfCheckAsk('Check Talby'));
});
