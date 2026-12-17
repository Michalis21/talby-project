'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {runWindowAction,validateWindowStep,processesFor,labelFor,findUserWindow}=require('../src/core/window-control.cjs');
const fs=require('node:fs');const path=require('node:path');
const {runSystemAction,validateSystemStep,parseSystemCommand}=require('../src/core/system-controls.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

// A stand-in for TalbySystemHost: it keeps a list of windows and changes their state
// the way Windows would, so the tests check what Talby reports against what happened.
function fakeHost(windows,{refuseFocus=false,keepOpen=false,keyboard=true}={}){
  const calls=[];
  return {calls,windows,async call(packet){
    calls.push(packet);
    if(packet.action==='apps')return {windows:windows.filter(w=>!w.closed).map(({handle,pid,app,title})=>({handle,pid,app,title}))};
    if(packet.action==='window'){
      const w=windows.find(x=>x.handle===packet.target.handle&&x.pid===packet.target.pid&&!x.closed);
      if(!w)throw Object.assign(new Error('That window is no longer open.'),{code:'closed',notStarted:true});
      if(packet.op==='close'){if(!keepOpen)w.closed=true;return {closed:!keepOpen,waiting:keepOpen,verified:!keepOpen};}
      if(packet.op==='focus'&&refuseFocus)return {verified:false};
      w.state=packet.op;return {verified:true};
    }
    if(packet.action==='keyboard')return {verified:keyboard,window:{app:'notepad'}};
    throw new Error('unexpected '+packet.action);
  }};
}
const desk=()=>[
  {handle:'1A',pid:10,app:'chrome',title:'Inbox (3) - private subject'},
  {handle:'2B',pid:11,app:'Spotify',title:'Spotify Premium'},
  {handle:'3C',pid:12,app:'Code',title:'budget.xlsx - Visual Studio Code'},
  {handle:'4D',pid:99,app:'Talby',title:'Talby'},
];

test('English and Greek window requests become window actions',()=>{
  const cases=[
    ['Close Spotify.',{op:'close',app:'spotify'}],['Quit Discord',{op:'close',app:'discord'}],
    ['Switch to VS Code.',{op:'focus',app:'vs code'}],['Switch to Outlook',{op:'focus',app:'outlook'}],['Γύρνα στο Word',{op:'focus',app:'word'}],
    ['Minimize Chrome.',{op:'minimize',app:'chrome'}],['Hide this window',{op:'minimize',target:'current'}],['Minimize it',{op:'minimize',target:'current'}],
    ['Maximize this window.',{op:'maximize',target:'current'}],['Restore Notepad',{op:'restore',app:'notepad'}],
    ['Bring that window back.',{op:'restore',target:'current'}],['Bring Spotify back',{op:'restore',app:'spotify'}],
    ['Show my open windows.',{op:'list'}],
    ['Κλείσε το Spotify',{op:'close',app:'spotify'}],['Ελαχιστοποίησε το Chrome',{op:'minimize',app:'chrome'}],
    ['Μεγιστοποίησε αυτό το παράθυρο',{op:'maximize',target:'current'}],['Πήγαινε στο Chrome',{op:'focus',app:'chrome'}],
    ['Φέρε πίσω το Chrome',{op:'restore',app:'chrome'}],['Δείξε μου τα ανοιχτά παράθυρα',{op:'list'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'window',...want},text);
});

test('nearby phrases keep their existing meaning',()=>{
  assert.equal(parseIntent('Open Chrome').type,'app');
  assert.equal(parseIntent('Go to YouTube').type,'website');
  assert.equal(parseIntent('Help me focus for 25 minutes').type,'timer');
  assert.equal(parseIntent('Close the timer').type,'ai');
  assert.equal(parseIntent('Close all tabs').type,'ai');
  assert.notEqual(parseIntent('Close the microphone').type,'window');
  // Any Start menu app opens now; Talby checks the Start menu before launching and asks when nothing matches.
  assert.equal(parseIntent('Bring up Outlook').type,'start-app');
  assert.equal(parseIntent('Exit full screen').combo,'f11');
  assert.deepEqual(parseIntent('Switch to dictation mode'),{type:'help',topic:'dictation'});
  // Dark mode is a Windows setting, never a window to switch to.
  assert.deepEqual(parseIntent('Switch to dark mode'),{type:'system',control:'dark-mode',state:'on'});
  assert.equal(parseIntent('Maximize current window').type,'desktop-position');
  assert.equal(parseIntent('Put Chrome on the left').type,'clarify');
  // Moving a window to one side stays with the connected-window flow, which checks access.
  assert.deepEqual(parseIntent('Put this window on the left.'),{type:'desktop-position',index:'current',position:'left'});
  assert.deepEqual(parseIntent('Βάλε αυτό το παράθυρο δεξιά'),{type:'desktop-position',index:'current',position:'right'});
});

test('a vague close asks which app instead of guessing',()=>{
  for(const text of ['Close that','Close it','Κλείσε αυτό']){const r=parseIntent(text);assert.equal(r.type,'clarify',text);assert.match(r.message,/Spotify|εφαρμογής/);}
});

test('plans from a model are checked like spoken commands',()=>{
  assert.deepEqual(validatePlanStep({type:'window',op:'minimize',app:'Chrome'}),{type:'window',op:'minimize',app:'Chrome'});
  assert.deepEqual(validatePlanStep({type:'window',op:'list'}),{type:'window',op:'list'});
  for(const bad of [{type:'window',op:'kill',app:'Chrome'},{type:'window',op:'close'},{type:'window',op:'close',app:''},{type:'window',op:'close',app:'x'.repeat(61)},
    {type:'window',op:'close',app:'Chrome',target:'current'},{type:'window',op:'list',app:'Chrome'},{type:'window',op:'focus',target:'everything'},{type:'window',op:'focus',app:'a\u0000b'},
    {type:'window',op:'left',app:'Chrome'}])
    assert.throws(()=>validatePlanStep(bad),JSON.stringify(bad));
  assert.doesNotThrow(()=>validateAction({type:'window',op:'close',app:'Spotify'}));
  assert.throws(()=>validateAction({type:'window',op:'close',app:'Spotify',force:true}));
});

test('named apps resolve through the app catalogue and spoken names',()=>{
  assert.ok(processesFor('Chrome').processes.includes('chrome'));
  assert.deepEqual(processesFor('VS Code').processes,['code']);
  assert.deepEqual(processesFor('the Teams app').processes,['ms-teams','teams']);
  assert.equal(processesFor('my budget').guess,true);
  assert.equal(labelFor('chrome'),'Chrome');assert.equal(labelFor('code'),'VS Code');assert.equal(processesFor('vs code').label,'VS Code');
});

test('window changes report only what the window state confirms',async()=>{
  const host=fakeHost(desk());
  let r=await runWindowAction({type:'window',op:'minimize',app:'chrome'},{host,talbyPid:99});
  assert.equal(r.evidence.state,'verified');assert.match(r.message,/^Minimized Chrome/);assert.equal(host.windows[0].state,'minimize');
  validateActionResult('window',r,{type:'window',op:'minimize',app:'chrome'});
  r=await runWindowAction({type:'window',op:'focus',app:'VS Code'},{host,talbyPid:99});
  assert.match(r.message,/^Switched to/);assert.equal(host.windows[2].state,'focus');
  // Windows sometimes refuses to bring a window forward: Talby says so instead of claiming it worked.
  r=await runWindowAction({type:'window',op:'focus',app:'Spotify'},{host:fakeHost(desk(),{refuseFocus:true}),talbyPid:99});
  assert.equal(r.evidence.state,'handoff');assert.match(r.message,/taskbar/);
  validateActionResult('window',r,{type:'window',op:'focus',app:'Spotify'});
});

test('closing asks the app to close and reports when it is still asking something',async()=>{
  const host=fakeHost(desk());
  let r=await runWindowAction({type:'window',op:'close',app:'Spotify'},{host,talbyPid:99});
  assert.equal(r.evidence.state,'verified');assert.equal(host.windows[1].closed,true);assert.match(r.message,/^Closed Spotify/);
  r=await runWindowAction({type:'window',op:'close',app:'chrome'},{host:fakeHost(desk(),{keepOpen:true}),talbyPid:99});
  assert.equal(r.evidence.state,'handoff');assert.match(r.message,/save/);
  // Closing never targets a window just because its title contains the words.
  const guessed=fakeHost(desk());
  await assert.rejects(runWindowAction({type:'window',op:'close',app:'budget'},{host:guessed,talbyPid:99}),/isn’t open/);
  assert.equal(guessed.calls.filter(c=>c.action==='window').length,0);
  // Other actions may use the title to find a window ("switch to the budget").
  r=await runWindowAction({type:'window',op:'focus',app:'budget'},{host:fakeHost(desk()),talbyPid:99});
  assert.equal(r.evidence.state,'verified');
});

test('an app that is not open is reported without touching any window',async()=>{
  const host=fakeHost(desk());
  await assert.rejects(runWindowAction({type:'window',op:'focus',app:'Notepad'},{host,talbyPid:99}),e=>/Notepad isn’t open\. Say “Open Notepad”/.test(e.message)&&e.notStarted);
  assert.equal(host.calls.filter(c=>c.action==='window').length,0);
});

test('Talby never acts on its own window',async()=>{
  const host=fakeHost(desk());
  await assert.rejects(runWindowAction({type:'window',op:'close',app:'Talby'},{host,talbyPid:99}),/isn’t open/);
  const list=await runWindowAction({type:'window',op:'list'},{host,talbyPid:99});
  assert.doesNotMatch(list.message,/Talby/);
});

test('the open-window list names apps without private window titles',async()=>{
  const r=await runWindowAction({type:'window',op:'list'},{host:fakeHost(desk()),talbyPid:99});
  assert.match(r.message,/Chrome/);assert.match(r.message,/Spotify/);
  assert.doesNotMatch(r.message,/Inbox|private subject|budget/);
  validateActionResult('window',r,{type:'window',op:'list'});
});

test('"this window" uses the window from before Talby opened, or asks',async()=>{
  const host=fakeHost(desk());
  const r=await runWindowAction({type:'window',op:'maximize',target:'current'},{host,remembered:{handle:'3C',pid:12,app:'Code'},talbyPid:99});
  assert.equal(r.evidence.state,'verified');assert.equal(host.windows[2].state,'maximize');
  await assert.rejects(runWindowAction({type:'window',op:'maximize',target:'current'},{host,talbyPid:99}),e=>e.code==='clarify'&&e.notStarted);
});

// Windows regression (r2/r3): asking the helper for the front window every time Talby was
// summoned stopped Windows from handing focus over, so "Focus window" needed a click.
test('summoning Talby never starts the system helper; "this window" is found only when needed',async()=>{
  const src=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  const start=src.indexOf('function activate(');assert.ok(start>0);
  const body=src.slice(start,src.indexOf('\nfunction ',start+10));
  assert.doesNotMatch(body,/systemHost|rememberUserWindow|findUserWindow|rememberedWindow/);
  assert.doesNotMatch(src,/rememberUserWindow/);
  // Talby in front: the first app window below it (front-to-back order) is "this window".
  const host=fakeHost([{handle:'4D',pid:99,app:'Talby',title:'Talby'},...desk().slice(0,3)]);
  const call=host.call.bind(host);host.call=async p=>p.action==='foreground'?{window:{handle:'4D',pid:99,app:'Talby'}}:call(p);
  assert.equal(host.calls.length,0);
  const r=await runWindowAction({type:'window',op:'minimize',target:'current'},{host,remembered:()=>findUserWindow(host,{talbyPid:99}),talbyPid:99});
  assert.equal(r.evidence.state,'verified');assert.equal(host.windows[1].state,'minimize');assert.match(r.message,/Chrome|chrome/i);
  // Another app in front is used directly.
  const h2=fakeHost(desk());const c2=h2.call.bind(h2);h2.call=async p=>p.action==='foreground'?{window:{handle:'2B',pid:11,app:'Spotify'}}:c2(p);
  assert.equal((await findUserWindow(h2,{talbyPid:99})).handle,'2B');
  // Only Talby open: ask which window.
  const h3=fakeHost([{handle:'4D',pid:99,app:'Talby',title:'Talby'}]);const c3=h3.call.bind(h3);h3.call=async p=>p.action==='foreground'?{window:{handle:'4D',pid:99}}:c3(p);
  await assert.rejects(runWindowAction({type:'window',op:'maximize',target:'current'},{host:h3,remembered:()=>findUserWindow(h3,{talbyPid:99}),talbyPid:99}),e=>e.code==='clarify');
  // Named-app actions never look up "this window".
  let asked=0;await runWindowAction({type:'window',op:'minimize',app:'spotify'},{host:fakeHost(desk()),remembered:async()=>{asked++;return null;},talbyPid:99});
  assert.equal(asked,0);
});

test('window results without window-state evidence are rejected',()=>{
  assert.throws(()=>validateActionResult('window',{message:'Done',kind:'window'},{type:'window',op:'close',app:'Spotify'}));
  assert.throws(()=>validateActionResult('window',{message:'Done',kind:'window',evidence:{state:'verified',method:'local-state'}},{type:'window',op:'close',app:'Spotify'}));
});

test('the review card says closing lets the app ask to save',()=>{
  const review=actionReview({type:'window',op:'close',app:'Spotify'});
  assert.equal(review.target,'Spotify');assert.match(review.data,/save/);
});

test('keyboard language and Settings pages in English and Greek',()=>{
  const cases=[
    ['Switch my keyboard to Greek.',{control:'keyboard',language:'greek'}],['Change the keyboard language to English',{control:'keyboard',language:'english'}],
    ['Άλλαξε το πληκτρολόγιο σε ελληνικά',{control:'keyboard',language:'greek'}],
    ['Open my settings.',{control:'settings',page:'home'}],['Open sound settings',{control:'settings',page:'sound'}],['Show display settings',{control:'settings',page:'display'}],
    ['Open Windows Update',{control:'settings',page:'update'}],['Άνοιξε τις ρυθμίσεις',{control:'settings',page:'home'}],['Άνοιξε τις ρυθμίσεις ήχου',{control:'settings',page:'sound'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'system',...want},text);
  assert.equal(parseIntent('Switch my keyboard to Klingon').type,'clarify');
  assert.equal(parseIntent('Open Bluetooth settings').control,'bluetooth-settings');
  assert.throws(()=>validateSystemStep({type:'system',control:'settings',page:'regedit'}));
  assert.throws(()=>validateSystemStep({type:'system',control:'keyboard',language:'00000408'}));
  assert.throws(()=>validateSystemStep({type:'system',control:'settings',page:'home',level:3}));
});

test('Settings pages open only their fixed address and report a handoff',async()=>{
  const opened=[];
  const r=await runSystemAction({type:'system',control:'settings',page:'sound'},{openSettings:async uri=>opened.push(uri)});
  assert.deepEqual(opened,['ms-settings:sound']);assert.equal(r.evidence.state,'handoff');
  validateActionResult('system',r,{type:'system',control:'settings',page:'sound'});
});

test('keyboard switching targets the app the person was using and reports honestly',async()=>{
  const host=fakeHost(desk());
  let r=await runSystemAction({type:'system',control:'keyboard',language:'greek'},{host,remembered:{handle:'3C',pid:12}});
  const packet=host.calls.at(-1);
  assert.deepEqual(packet,{action:'keyboard',layout:'00000408',target:{handle:'3C',pid:12}});
  assert.equal(r.evidence.state,'verified');assert.equal(r.message,'Keyboard switched to Greek in Notepad.','friendly app name, not the process name');
  validateActionResult('system',r,{type:'system',control:'keyboard',language:'greek'});
  r=await runSystemAction({type:'system',control:'keyboard',language:'english'},{host:fakeHost(desk(),{keyboard:false})});
  assert.equal(r.evidence.state,'handoff');assert.match(r.message,/Win \+ Space/);
  validateActionResult('system',r,{type:'system',control:'keyboard',language:'english'});
  // Only the keyboard switch may come back unconfirmed.
  assert.throws(()=>validateActionResult('system',{message:'x',kind:'system',evidence:{state:'handoff',method:'system-read-back'}},{type:'system',control:'volume-set',level:3}));
});

test('Always on top: pin and unpin a window, read back by the helper',async()=>{
  const {parseWindowCommand,runWindowAction,validateWindowStep}=require('../src/core/window-control.cjs');
  for(const [said,step] of [['pin this window on top',{type:'window',op:'pin',target:'current'}],['keep notepad on top',{type:'window',op:'pin',app:'notepad'}],['make this window always on top',{type:'window',op:'pin',target:'current'}],['pin it',{type:'window',op:'pin',target:'current'}],['unpin this window',{type:'window',op:'unpin',target:'current'}],['stop keeping notepad on top',{type:'window',op:'unpin',app:'notepad'}],['unpin notepad from the top',{type:'window',op:'unpin',app:'notepad'}]])
    assert.deepEqual(parseWindowCommand(said),step,said);
  for(const said of ['pin calculator','pin this tab','keep the tab on top','unpin this tab'])assert.ok(!['pin','unpin'].includes(parseWindowCommand(said)?.op),said);
  assert.deepEqual(validateWindowStep({type:'window',op:'pin',target:'current'}),{type:'window',op:'pin',target:'current'});
  const calls=[];const host={call:async r=>{calls.push(r);return {verified:true,window:{}};}};
  const r=await runWindowAction({type:'window',op:'pin',target:'current'},{host,remembered:{handle:'1A',pid:42,app:'Notepad'},talbyPid:1});
  assert.equal(calls[0].op,'pin');assert.match(r.message,/^Pinned Notepad on top: it stays above other windows\. Say “Unpin Notepad” to stop\.$/);assert.equal(r.evidence.state,'verified');
  const u=await runWindowAction({type:'window',op:'unpin',target:'current'},{host,remembered:{handle:'1A',pid:42,app:'Notepad'},talbyPid:1});assert.equal(u.message,'Notepad is no longer kept on top.');
});
