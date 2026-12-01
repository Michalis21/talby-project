'use strict';
// SEC-010: logs never carry tokens, prompts or personal data. Talby's desktop
// app writes no log files (stderr only), and the gateway logs fixed event
// codes. This test keeps it that way by checking every console call.
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs');const path=require('path');
const root=path.join(__dirname,'..');
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);if(e.isDirectory())return e.name==='node_modules'||e.name==='admin'?[]:files(p);return /\.cjs$/.test(e.name)&&!/\.test\.cjs$/.test(e.name)?[p]:[];});}
const FORBIDDEN=/\b(req(uest)?\.(body|headers)|authorization|cookie|token|apiKey|api_key|secret|password|prompt|messages|transcript|email)\b/i;
function consoleCalls(text){const out=[];const re=/console\.(log|warn|error|info|debug)\(/g;let m;while((m=re.exec(text))){let depth=1,i=re.lastIndex;for(;i<text.length&&depth;i++){if(text[i]==='(')depth++;else if(text[i]===')')depth--;}out.push(text.slice(m.index,i));}return out;}
test('no console call in app or gateway code logs secrets, prompts or personal data',()=>{
  const bad=[];
  for(const file of [...files(path.join(root,'src')),...files(path.join(root,'server'))]){
    for(const call of consoleCalls(fs.readFileSync(file,'utf8')))if(FORBIDDEN.test(call))bad.push(`${path.relative(root,file)}: ${call.slice(0,120)}`);
  }
  assert.deepEqual(bad,[]);
});
test('the desktop app and gateway never open a log file',()=>{
  const bad=[];
  for(const file of [...files(path.join(root,'src')),...files(path.join(root,'server'))]){
    const text=fs.readFileSync(file,'utf8');
    if(/(appendFile(Sync)?|createWriteStream)\([^)]*\.log\b/.test(text))bad.push(path.relative(root,file));
  }
  assert.deepEqual(bad,[]);
});
test('gateway request failures log only the error category',()=>{
  const http=fs.readFileSync(path.join(root,'server/http.cjs'),'utf8');
  assert.match(http,/event:'request_failed',category:e\?\.name\|\|'Error'/);
});
