'use strict';
// Talby never suggests words it won't understand: every “Say …” example in the app must be handled.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),{interpretRequest}=require('../src/core/request-routing.cjs');
const told=require('../src/core/told-me.cjs');
// The app asks this one before the router, for what Talby does on the screen and with learned tasks.
const {parseCloudActions}=require('../src/core/cloud-actions.cjs');

// Answers to a question Talby just asked, or pieces of a longer sentence: these need the conversation around them.
const IN_CONTEXT=new Set(['Close','only me','restart Talby','Hey Talby','Connected','at 6 PM','from 2 PM to 3 PM','at 2 PM','5 minutes','1 hour 30 minutes',
  'Check whether','Spell','when it mentions in stock','this window','A bit more','not in the sources','enter them all']);
// Handled by the “things you told me” step, which runs before the router.
const TOLD=['Forget where I parked','I parked on level 3','What did I tell you?'];

function suggested(){
  const found=new Map();
  for(const dir of ['src','src/core','src/ui'])for(const name of fs.readdirSync(path.join(root,dir)).filter(f=>/\.(cjs|js|html)$/.test(f))){
    const file=path.join(dir,name);
    for(const m of fs.readFileSync(path.join(root,file),'utf8').matchAll(/\b(?:[Ss]ay(?:ing)?|[Aa]sk|[Tt]ry)(?: me)?(?: to)? [“"]([^”"\n]{3,80})[”"]/g))
      if(!/[$<>{}[\]\\+]|\.\.\.|…/.test(m[1]))found.set(m[1],file);
  }
  return found;
}

test('every phrase Talby suggests saying is understood',()=>{
  const phrases=suggested(),lost=[];
  assert.ok(phrases.size>150,'the examples are still found: '+phrases.size);
  for(const [phrase,file] of phrases){
    if(IN_CONTEXT.has(phrase)||TOLD.includes(phrase))continue;
    const got=interpretRequest(phrase);
    if((!got||got.type==='ai')&&!parseCloudActions(phrase))lost.push(`${phrase} (${file})`);
  }
  assert.deepEqual(lost,[]);
});

test('the examples about what you told Talby work, also before anything is saved',()=>{
  for(const phrase of TOLD)assert.ok(told.parseTold(phrase,[]),phrase);
  assert.match(told.unknownMessage(told.parseTold('Forget where I parked',[]).what),/nothing to forget/);
  assert.equal(told.parseTold('forget about the meeting',[]),null);
});
