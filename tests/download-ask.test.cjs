'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseDownloadAsk,DownloadAsk,doneText,endText}=require('../src/core/download-ask.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
const op=text=>{const i=interpretRequest(text,{messages:[]});return i.topic==='download-watch'?i.op:i.type;};
test('asking about a download, the way people say it',()=>{
  for(const t of ['Let me know when my download finishes','Tell me when the download is done','When my download is finished, tell me','Ping me once the download completes','Please let me know when my downloads are done','Keep an eye on my download'])assert.equal(op(t),'start',t);
  for(const t of ['How’s my download going?','Is my download done yet?','Has the download finished?','Any downloads running?','What’s downloading right now?'])assert.equal(op(t),'status',t);
  assert.equal(op('Stop waiting for my download'),'stop');
  for(const t of ['Show my downloads','How do downloads work?','When the download is done, shut down the computer','Watch my downloads folder','Download Firefox','Tell me when a new file appears in Downloads'])assert.ok(!['start','status','stop'].includes(op(t)),t);
  assert.equal(parseDownloadAsk(null),null);
});
test('“this page” gets a question, never a promise',()=>{
  for(const t of ['Keep an eye on this page','Watch this page and tell me when it changes','Let me know when it’s back in stock','Tell me if the price of this drops']){const i=interpretRequest(t,{messages:[]});assert.equal(i.type,'clarify',t);assert.match(i.message,/Which page\?/);}
  assert.equal(interpretRequest('Watch https://example.com/a and tell me when it changes',{messages:[]}).type,'schedule');
});
// A pretend Downloads folder and clock.
function bench(files){
  const b={t:1e12,files:files.map(f=>({mtime:1e12,...f})),done:[],end:[]};
  b.ask=new DownloadAsk({list:async()=>b.files.map(f=>({...f})),now:()=>b.t,setTimer:()=>({}),clearTimer:()=>{},wait:async ms=>{b.t+=ms;b.grow?.();},onDone:(f,left)=>b.done.push([f.name,left]),onEnd:r=>b.end.push(r)});
  b.tick=async(n=1)=>{for(let i=0;i<n;i++){b.t+=1500;await b.ask.tick();}};return b;
}
const old={name:'old.pdf',size:10,mtime:1e12-864e5};
test('Chrome: a temporary name becomes the real one; told once, then it stops looking',async()=>{
  const b=bench([old,{name:'Unconfirmed 1234.crdownload',size:5e6}]);b.grow=()=>{b.files[1].size+=7e6;};
  assert.match(await b.ask.status(),/^Your download: 12 MB so far, 10 MB a second\. Say “Let me know/);assert.match(await b.ask.start(),/^I’ll tell you the moment it’s done\. Your download: 19 MB so far/);
  await b.tick(3);assert.deepEqual(b.done,[]);b.files[1]={name:'film.mp4',size:3e7,mtime:b.t};await b.tick(1);assert.deepEqual(b.done,[],'its size must hold still first');await b.tick(3);
  assert.deepEqual(b.done,[['film.mp4',0]]);assert.equal(b.ask.active,null);assert.equal(doneText({name:'film.mp4',size:3e7}),'Download finished: “film.mp4” (30 MB).');assert.deepEqual(b.end,[]);
});
test('Firefox: the real name is there from the start, next to a .part file',async()=>{
  const b=bench([{name:'app.zip',size:0},{name:'app.zip.part',size:4e6}]);await b.ask.start();b.files[0].size=100;await b.tick(4);assert.deepEqual(b.done,[]);
  b.files=[{name:'app.zip',size:9e6,mtime:b.t}];await b.tick(3);assert.deepEqual(b.done,[['app.zip',0]]);
});
test('two downloads are told one by one',async()=>{
  const b=bench([{name:'a.zip.crdownload',size:1},{name:'b.zip.crdownload',size:1}]);await b.ask.start();b.files[0]={name:'a.zip',size:9,mtime:b.t};await b.tick(3);assert.deepEqual(b.done,[['a.zip',1]]);assert.ok(b.ask.active);
  b.files[1]={name:'b.zip',size:9,mtime:b.t};await b.tick(3);assert.deepEqual(b.done.at(-1),['b.zip',0]);assert.equal(b.ask.active,null);
});
test('a cancelled download is not called finished; an old leftover is not a download',async()=>{
  const b=bench([old,{name:'x.iso.crdownload',size:5}]);await b.ask.start();b.files.pop();await b.tick(6);assert.deepEqual(b.done,[]);assert.deepEqual(b.end,['gone']);assert.match(endText('gone'),/stopped before it finished/);
  const left=bench([old,{name:'y.iso.crdownload',size:5,mtime:1e12-864e5}]);assert.equal(await left.ask.status(),'Nothing is arriving in your Downloads folder right now.');
});
test('nothing running: a file that just arrived is named, otherwise the next one is waited for',async()=>{
  const just=bench([old,{name:'report.pdf',size:2e6,mtime:1e12-20000}]);assert.match(await just.ask.start(),/^“report\.pdf” \(2 MB\) has already finished/);assert.equal(just.ask.active,null);
  const b=bench([old]);assert.match(await b.ask.start(),/as soon as the next download finishes/);await b.tick(20);assert.deepEqual(b.end,[]);b.files.push({name:'z.png',size:4,mtime:b.t});await b.tick(2);assert.deepEqual(b.done,[['z.png',0]]);
  const long=bench([old]);await long.ask.start();long.t+=13*3600000;await long.tick();assert.deepEqual(long.end,['timeout']);assert.equal(long.ask.stop(),false);
});
