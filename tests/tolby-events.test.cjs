const test=require('node:test'),assert=require('node:assert/strict');
const {EventWatcher}=require('../src/core/tolby-events.cjs');const policy=require('../src/core/nudge-policy.cjs');
test('a finished download is announced on the second poll after it stops growing, within 20 seconds of finishing at a 10 s poll',()=>{
  let t=0;const w=new EventWatcher({now:()=>t});
  assert.deepEqual(w.scanDownloads([{name:'old.pdf',size:10}]),[]);
  t=10000;assert.deepEqual(w.scanDownloads([{name:'old.pdf',size:10},{name:'setup.exe.crdownload',size:5}]),[],'partial files are ignored');
  t=20000;assert.deepEqual(w.scanDownloads([{name:'old.pdf',size:10},{name:'setup.exe',size:300e6}]),[],'first sight of the finished file');
  t=30000;const found=w.scanDownloads([{name:'old.pdf',size:10},{name:'setup.exe',size:300e6}]);
  assert.equal(found.length,1);assert.match(found[0].text,/Download finished: “setup\.exe” \(300 MB\)/);assert.equal(found[0].say,'Show setup.exe in its folder');
  assert.ok(t-20000<=20000,'announced within 20 s of the file finishing (poll 10 s)');
  assert.deepEqual(w.scanDownloads([{name:'old.pdf',size:10},{name:'setup.exe',size:300e6}]),[],'never twice');
});
test('a file still growing is not announced, and the first listing is only a baseline',()=>{
  let t=0;const w=new EventWatcher({now:()=>t});w.scanDownloads([]);
  w.scanDownloads([{name:'a.zip',size:1}]);w.scanDownloads([{name:'a.zip',size:2}]);assert.equal(w.scanDownloads([{name:'a.zip',size:3}]).length,0);
  assert.equal(w.scanDownloads([{name:'a.zip',size:3}]).length,1);
});
test('a meeting is announced once, 10 minutes or less before it starts',()=>{
  let t=1e12;const w=new EventWatcher({now:()=>t}),ev=[{title:'Design review',start:t+9*60000},{title:'Later',start:t+60*60000},{title:'All day',start:t+1000,allDay:true}];
  const first=w.scanMeetings(ev);assert.equal(first.length,1);assert.match(first[0].text,/Design review.*in 9 min/);
  assert.equal(w.scanMeetings(ev).length,0);t+=51*60000;assert.equal(w.scanMeetings(ev).length,1);
});
test('offers expire, are bounded and still pass through the nudge policy',()=>{
  let t=1e12;const w=new EventWatcher({now:()=>t});for(let i=0;i<9;i++)w.offer('x'+i,'t','s','w');assert.equal(w.offers.length,5);
  const o=w.current();assert.ok(policy.allow({id:o.id,now:t,context:{fullscreen:true}}).ok===false);assert.ok(policy.allow({id:o.id,now:t}).ok);
  t+=11*60000;assert.equal(w.current(),null);
});
test('a meeting with a call link offers a one-tap Join, other locations do not',()=>{
  const {EventWatcher,callLink}=require('../src/core/tolby-events.cjs');
  assert.equal(callLink('https://meet.google.com/abc-defg-hij'),'https://meet.google.com/abc-defg-hij');
  assert.equal(callLink('Join: https://acme.zoom.us/j/123?pwd=x'),'https://acme.zoom.us/j/123?pwd=x');
  assert.equal(callLink('https://evil.example/meet.google.com'),null);
  assert.equal(callLink('Room 4'),null);
  const w=new EventWatcher({now:()=>1e12});
  const [o]=w.scanMeetings([{title:'Standup',start:1e12+5*60000,location:'https://meet.google.com/abc-defg-hij'}]);
  assert.equal(o.say,'Open https://meet.google.com/abc-defg-hij');
  const [p]=new EventWatcher({now:()=>1e12}).scanMeetings([{title:'Lunch',start:1e12+5*60000,location:'Cafe'}]);
  assert.equal(p.say,null);
});
