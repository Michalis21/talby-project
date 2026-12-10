'use strict';
// UX-011 release sweep: no placeholder copy in what people see, and no button without a handler.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const ui=path.join(__dirname,'../src/ui');
const files=fs.readdirSync(ui).filter(f=>/\.(js|html)$/.test(f));
const js=files.filter(f=>f.endsWith('.js')).map(f=>fs.readFileSync(path.join(ui,f),'utf8')).join('\n');
const PLACEHOLDER=/\b(lorem|ipsum|TODO|FIXME|TBD|XXX)\b|coming soon|not implemented|\[insert|dummy text|sample text here/i;

test('no placeholder copy in the window, pill or dialogs',()=>{
  for(const f of files){
    const lines=fs.readFileSync(path.join(ui,f),'utf8').split('\n');
    lines.forEach((line,i)=>{
      // Strings and markup only: comments are for developers.
      const visible=line.replace(/\/\/.*$/,'').replace(/\/\*.*?\*\//g,'').replace(/<!--.*?-->/g,'').replace(/placeholder="[^"]*"/g,'');
      assert.doesNotMatch(visible,PLACEHOLDER,`${f}:${i+1}`);
    });
  }
});

test('every button in the window and pill has a handler',()=>{
  for(const page of ['index.html','pill.html']){
    const html=fs.readFileSync(path.join(ui,page),'utf8');
    for(const [,attrs] of html.matchAll(/<button\b([^>]*)>/g)){
      if(/type="submit"/.test(attrs))continue;
      const id=(attrs.match(/\bid="([^"]+)"/)||[])[1];
      if(!id){assert.match(attrs,/data-[a-z-]+=/,`${page}: a button without an id needs a data- hook: ${attrs}`);continue;}
      assert.ok(js.includes(`'${id}'`)||js.includes(`"${id}"`)||js.includes('#'+id),`${page}: #${id} is never wired up`);
    }
  }
});

test('the user-facing replies in the main process carry no placeholder copy',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  for(const [,s] of main.matchAll(/(?:complete|addMessage\('assistant',)\(?\s*[`'"]([^`'"]{8,})[`'"]/g))assert.doesNotMatch(s,PLACEHOLDER,s);
});

test('ACT-003: mail, chat and tab requests Talby cannot do yet get an honest answer, never an AI guess',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  const ask=t=>interpretRequest(t,{readClipboard:()=>''});
  for(const t of ['Find the latest email about the project.','Show me emails I haven’t replied to.','Summarize the important messages I received today.','Find all the things I need to do from my latest emails.','Label these messages as Talby Research.'])
    assert.match(ask(t).message||'',/can’t read your email yet.*Open Gmail/,t);
  assert.match(ask('Find the latest discussion about this issue.').message,/Slack or Teams/);
  assert.match(ask('Summarize what was said in Slack today').message,/Slack or Teams/);
  assert.match(ask('Group all my Talby research tabs together.').message,/can’t group browser tabs/);
  // Still handled elsewhere: opening the app, writing, questions about email, pasted text.
  for(const t of ['Open Gmail','Write an email to my boss asking for Friday off','What is a good email subject line for a job application?','Summarize this email I pasted: hello there'])assert.notEqual(ask(t).type,'blocked',t);
});

test('CAT-A015: switching back to command mode is understood, not sent to the AI',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const t of ['Switch to command mode.','Go back to command mode','Stop dictation.','Exit dictation mode'])assert.deepEqual(interpretRequest(t,{readClipboard:()=>''}),{type:'help',topic:'command-mode'},t);
  assert.equal(interpretRequest('Switch to dictation mode.',{readClipboard:()=>''}).topic,'dictation');
  assert.equal(interpretRequest('switch to chrome',{readClipboard:()=>''}).type,'window');
});
