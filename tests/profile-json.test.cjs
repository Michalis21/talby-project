'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {ProfileJson}=require('../src/core/profile-json.cjs');
const profile=(chats=4,messages=20)=>({settings:{a:1,off:undefined},timers:[{id:'t',due:5}],chats:Array.from({length:chats},(_,c)=>({id:'c'+c,title:'Chat “'+c+'”',pending:null,messages:Array.from({length:messages},(_,i)=>({id:c+'-'+i,role:i%2?'assistant':'user',text:'Hi \u2028 é 🐢 \ud800 "'+i,time:i,gone:undefined,...(i%5===0?{links:[{url:'x'}]}:{})}))})),active:'c0'});

test('the saved text is exactly what JSON.stringify gives, on the first save and after every kind of change',()=>{
  const db=profile(),w=new ProfileJson(),same=()=>assert.equal(w.bytes(db).toString(),JSON.stringify(db));same();same();
  const m=db.chats[2].messages;
  const changes=[()=>{m[1].text='edited';},()=>{m[1].doneMs=12;},()=>{delete m[1].time;},()=>{m[0].links[0].url='changed inside';},()=>{m[3].extra={deep:[1]};},()=>{m[3].extra.deep.push(2);},()=>{m[3].extra=null;},
    ()=>{m[4].text=undefined;},()=>{m[6].time=NaN;},()=>{m[6].time=-0;},()=>{m[6].time=0;},()=>{const {id,role,...rest}=m[7];m[7]={...rest,role,id};},()=>{const v=m[8].role;delete m[8].role;m[8].role=v;},()=>{m.splice(2,3);},()=>{m.reverse();},()=>{m.push(null,undefined,'x',new Date(5),{toJSON:()=>'j'});},
    ()=>{db.chats[1].title='New';},()=>{db.chats[1].messages=undefined;},()=>{db.chats.unshift({id:'n',messages:[]});},()=>{db.chats.push(null);},()=>{db.settings=undefined;},()=>{db.chats=null;}];
  for(const change of changes){change();same();same();}
});
test('random edits never make the kept text differ from a fresh one',()=>{
  const db=profile(6,30),w=new ProfileJson();let seed=7;const r=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;},values=['x',1,true,null,undefined,[1],{a:{b:1}},'long '.repeat(20)],keys=['text','time','kind','extra'];
  for(let i=0;i<600;i++){const c=db.chats[r(6)],m=c.messages[r(c.messages.length)];if(r(9)===0)delete m[keys[r(4)]];else if(m.extra?.a&&r(2))m.extra.a.b=i;else m[keys[r(4)]]=structuredClone(values[r(8)]);assert.equal(w.bytes(db).toString(),JSON.stringify(db));}
});
test('a field counts as saved only when the file is byte for byte what was written',()=>{
  const db=profile(),w=new ProfileJson(),disk=Buffer.from(w.bytes(db));
  assert.equal(w.onDisk('timers',disk),null,'nothing counts before the write has succeeded');w.saved();
  assert.equal(w.onDisk('timers',disk),JSON.stringify(db.timers));assert.equal(w.onDisk('settings',disk),'{"a":1}');assert.equal(w.onDisk('missing',disk),undefined);
  const bad=Buffer.from(disk);bad[bad.length-2]^=1;assert.equal(w.onDisk('timers',bad),null);assert.equal(w.onDisk('timers',disk.subarray(0,-1)),null);assert.equal(w.onDisk('timers',undefined),null);
  db.timers=[];w.bytes(db);assert.equal(w.onDisk('timers',disk),'[{"id":"t","due":5}]','a save that failed does not replace what is known to be on disk');
});
test('with a long history a repeated save rebuilds far less than a full one',()=>{
  const db=profile(60,200),w=new ProfileJson(),clock=f=>{const t=[];for(let i=0;i<7;i++){const s=performance.now();f();t.push(performance.now()-s);}return t.sort((a,b)=>a-b)[3];};
  for(const c of db.chats)for(const m of c.messages){m.text='A typical answer. '.repeat(30);delete m.links;}w.bytes(db);
  const full=clock(()=>JSON.stringify(db)),again=clock(()=>w.bytes(db));assert.ok(again<full/2,`${again.toFixed(1)} ms against ${full.toFixed(1)} ms`);
});
test('the app saves through it and still checks the file before it says a change is saved',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/function save\(\)\{atomicWrite\(dataPath\(\),profileJson\.bytes\(db\)\);profileJson\.saved\(\);savedVersion\+\+;\}/);
  assert.match(main,/function savedField\(field\)\{try\{return profileJson\.onDisk\(field,fs\.readFileSync\(dataPath\(\)\)\);\}catch\{return null;\}\}/);
});
