'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {EventEmitter}=require('node:events');
const {parseSystemCommand,validateSystemStep,SystemHost,runSystemAction,batteryMessage,CONTROLS}=require('../src/core/system-controls.cjs');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {validateAction,validateActionResult,actionReview,describeActions}=require('../src/core/action-registry.cjs');

test('English and Greek requests become computer controls',()=>{
  const cases=[
    ['Set the volume to 30',{control:'volume-set',level:30}],['volume 45%',{control:'volume-set',level:45}],
    ['Turn it up',{control:'volume-up'}],['Volume down by twenty',{control:'volume-down',step:20}],['louder please',{control:'volume-up'}],
    ['Mute',{control:'mute'}],['Unmute the sound',{control:'unmute'}],
    ['Set brightness to 70',{control:'brightness-set',level:70}],['Make the screen dimmer',{control:'brightness-down'}],
    ['How much battery do I have left?',{control:'battery'}],['Am I charging',{control:'battery'}],
    ['Lock my computer',{control:'lock'}],['Turn off Wi-Fi',{control:'wifi-settings',state:'off'}],['Turn Bluetooth on',{control:'bluetooth-settings',state:'on'}],['Wi-Fi settings',{control:'wifi-settings'}],['Κλείσε το wifi',{control:'wifi-settings',state:'off'}],['Open Bluetooth settings',{control:'bluetooth-settings'}],['Turn on night light',{control:'nightlight-settings'}],
    ['Βάλε την ένταση στο τριάντα',{control:'volume-set',level:30}],['Δυνάμωσε τον ήχο',{control:'volume-up'}],['Χαμήλωσε',{control:'volume-down'}],
    ['Σίγαση',{control:'mute'}],['Φωτεινότητα στο 40',{control:'brightness-set',level:40}],['Πόση μπαταρία έχω',{control:'battery'}],['Κλείδωσε τον υπολογιστή',{control:'lock'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'system',...want},text);
});

test('nearby phrases keep their existing meaning',()=>{
  assert.equal(parseIntent('Mute the microphone').type,'mic-off');
  assert.equal(parseIntent('Stop listening').type,'mic-off');
  assert.equal(parseIntent('What is the volume of a sphere?').type,'ai');
  assert.equal(parseIntent('Lock in the deal with Anna').type,'ai');
  assert.equal(parseIntent('Pause Spotify').type,'spotify-media');
  assert.equal(parseIntent('Set the volume to 150').type,'clarify');
  assert.equal(parseSystemCommand(42),null);
});

test('steps are validated strictly',()=>{
  assert.deepEqual(validateSystemStep({type:'system',control:'volume-set',level:0}),{type:'system',control:'volume-set',level:0});
  assert.deepEqual(validatePlanStep({type:'system',control:'mute'}),{type:'system',control:'mute'});
  for(const bad of [{type:'system',control:'shutdown'},{type:'system',control:'volume-set'},{type:'system',control:'volume-set',level:101},{type:'system',control:'mute',level:3},{type:'system',control:'volume-up',step:0},{type:'system',control:'lock',extra:true}])
    assert.throws(()=>validateSystemStep(bad),undefined,JSON.stringify(bad));
  assert.equal(validateSystemStep({type:'timer'}),null);
});

test('the action registry describes and reviews the control',()=>{
  const contract=describeActions().find(c=>c.type==='system');
  assert.ok(contract);assert.deepEqual(contract.inputSchema.properties.control.enum,[...CONTROLS]);
  assert.deepEqual(validateAction({type:'system',control:'volume-set',level:20}),{type:'system',control:'volume-set',level:20});
  assert.match(actionReview({type:'system',control:'volume-set',level:20}).data,/Set the volume to 20%/);
  assert.match(actionReview({type:'system',control:'lock'}).reversibility,/Sign in again/);
});

test('results need the right Windows read-back',()=>{
  const ok=(control,evidence,extra={})=>validateActionResult('system',{message:'x',kind:'system',evidence},{type:'system',control,...extra});
  ok('volume-set',{state:'verified',method:'system-read-back'},{level:10});
  ok('lock',{state:'handoff',method:'system-lock-event'});
  ok('wifi-settings',{state:'handoff',method:'system-settings-uri'});
  assert.throws(()=>ok('volume-set',{state:'handoff',method:'system-read-back'},{level:10}));
  assert.throws(()=>ok('mute',{state:'handoff',method:'system-settings-uri'}));
  assert.throws(()=>ok('lock',{state:'verified',method:'system-read-back'}));
  assert.throws(()=>validateActionResult('system',{message:'x',kind:'system'},{type:'system',control:'mute'}));
});

function fakeHost(responses){const calls=[];return {calls,available:true,async call(packet){calls.push(packet);const r=responses[packet.action];if(r instanceof Error)throw r;return typeof r==='function'?r(packet):r;}};}

test('volume changes report the level Windows read back',async()=>{
  const host=fakeHost({volume:p=>({volume:{level:p.level??Math.min(100,60+p.delta),muted:false},before:{level:60,muted:false},verified:true})});
  assert.equal((await runSystemAction({type:'system',control:'volume-set',level:25},{host})).message,'Volume is at 25%.');
  assert.deepEqual(host.calls[0],{action:'volume',level:25});
  const up=await runSystemAction({type:'system',control:'volume-up'},{host});assert.equal(up.message,'Volume is at 70%.');assert.deepEqual(host.calls[1],{action:'volume',delta:10});
  await runSystemAction({type:'system',control:'volume-down',step:25},{host});assert.deepEqual(host.calls[2],{action:'volume',delta:-25});
  const max=fakeHost({volume:{volume:{level:100,muted:false},before:{level:100}}});
  assert.match((await runSystemAction({type:'system',control:'volume-up'},{host:max})).message,/already at the maximum/);
});

test('mute, brightness, battery and lock produce plain receipts',async()=>{
  const host=fakeHost({mute:p=>({volume:{level:40,muted:p.muted},verified:true}),brightness:{brightness:50,before:40,verified:true},status:{battery:{present:true,percent:64,pluggedIn:true,charging:true}},lock:{requested:true}});
  assert.equal((await runSystemAction({type:'system',control:'mute'},{host})).message,'Sound is muted.');
  assert.equal((await runSystemAction({type:'system',control:'unmute'},{host})).message,'Sound is on at 40%.');
  assert.equal((await runSystemAction({type:'system',control:'brightness-set',level:50},{host})).message,'Screen brightness is at 50%.');
  assert.equal((await runSystemAction({type:'system',control:'battery'},{host})).message,'Battery is at 64% and charging.');
  const locked=await runSystemAction({type:'system',control:'lock'},{host,waitForLock:async()=>true});
  assert.deepEqual(locked.evidence,{state:'verified',method:'system-lock-event'});
  const unseen=await runSystemAction({type:'system',control:'lock'},{host,waitForLock:async()=>false});
  assert.equal(unseen.evidence.state,'handoff');assert.match(unseen.message,/did not see/);
});

test('unsupported brightness surfaces the helper message',async()=>{
  const host=fakeHost({brightness:Object.assign(new Error('This display doesn’t let Windows change its brightness.'),{code:'unsupported'})});
  await assert.rejects(runSystemAction({type:'system',control:'brightness-up'},{host}),/doesn’t let Windows/);
});

test('settings pages open, and Night light says Windows keeps its switch',async()=>{
  const opened=[];let r=await runSystemAction({type:'system',control:'wifi-settings'},{openSettings:async uri=>opened.push(uri)});
  assert.deepEqual(opened,['ms-settings:network-wifi']);assert.equal(r.message,'Opened Wi-Fi settings.');
  r=await runSystemAction({type:'system',control:'nightlight-settings'},{openSettings:async uri=>opened.push(uri)});
  assert.match(r.message,/Windows doesn’t let apps flip Night light/);
});

test('Wi-Fi and Bluetooth switch for real with a read-back, and fall back to Settings honestly',async()=>{
  const opened=[];const openSettings=async uri=>opened.push(uri);
  const act=(control,state,radio)=>runSystemAction({type:'system',control,state},{openSettings,setRadio:async(kind,want)=>{assert.equal(kind,control==='wifi-settings'?'wifi':'bluetooth');assert.equal(want,state);if(radio instanceof Error)throw radio;return radio;}});
  let r=await act('bluetooth-settings','on',{found:true,access:'Allowed',before:'Off',state:'On'});
  assert.equal(r.message,'Bluetooth is on.');assert.deepEqual(r.evidence,{state:'verified',method:'system-read-back'});assert.deepEqual(opened,[]);
  validateActionResult('system',r,{type:'system',control:'bluetooth-settings',state:'on'});
  r=await act('bluetooth-settings','on',{found:true,access:'Allowed',before:'On',state:'On'});
  assert.equal(r.message,'Bluetooth was already on.');
  r=await act('wifi-settings','off',{found:true,access:'Allowed',before:'On',state:'Off'});
  assert.match(r.message,/^Wi-Fi is off\. Cloud AI and web lookups wait/);
  r=await act('wifi-settings','on',{found:false});
  assert.equal(r.message,'This PC has no Wi-Fi radio Talby can switch, so I opened Wi-Fi settings.');assert.deepEqual(opened,['ms-settings:network-wifi']);
  validateActionResult('system',r,{type:'system',control:'wifi-settings',state:'on'});
  r=await act('bluetooth-settings','off',{found:true,access:'DeniedByUser',before:'On',state:'On'});
  assert.match(r.message,/doesn’t let apps switch Bluetooth .*Radios/);
  r=await act('bluetooth-settings','off',{found:true,access:'Allowed',before:'On',state:'On'});
  assert.match(r.message,/airplane mode or a policy/);
  r=await act('bluetooth-settings','off',new Error('timeout'));
  assert.match(r.message,/didn’t answer, so I opened Bluetooth settings/);
  assert.throws(()=>validateSystemStep({type:'system',control:'nightlight-settings',state:'on'}));
  assert.throws(()=>validateSystemStep({type:'system',control:'wifi-settings',state:'maybe'}));
});

test('the radio script only ever contains fixed kinds and states',()=>{
  const {radioScript}=require('../src/core/radios.cjs');
  assert.match(radioScript('bluetooth','on'),/\$_\.Kind -eq 'Bluetooth'/);assert.match(radioScript('wifi','off'),/SetStateAsync\('Off'\)/);
  assert.throws(()=>radioScript('wifi; Remove-Item C:\\','on'));assert.throws(()=>radioScript('wifi','On; calc'));
});

test('battery wording covers desktops, discharging and saver',()=>{
  assert.match(batteryMessage({present:false}),/no battery/);
  assert.equal(batteryMessage({present:true,percent:30,pluggedIn:false,charging:false,minutesLeft:95},null,new Date(2026,11,22,14,30)),'Battery is at 30% with about 1 h 35 min left, until 16:05.');
  assert.equal(batteryMessage({present:true,percent:12,saver:true}),'Battery is at 12%. Windows is still working out how long that lasts. Battery saver is on.');
});

function helperDir(bytes='helper'){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'talby-sys-'));fs.mkdirSync(path.join(dir,'native-host'));
  fs.writeFileSync(path.join(dir,'native-host/TalbySystemHost.exe'),bytes);
  const manifest={protocol:1,platform:'windows-x64',files:[{path:'native-host/TalbySystemHost.exe',bytes:Buffer.byteLength(bytes),sha256:crypto.createHash('sha256').update(bytes).digest('hex')}]};
  return {dir,manifest};
}
function fakeSpawn(reply,seen=[]){return (binary,args,options)=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{};
  child.stdin={on(){},end(data){seen.push({binary,options,packet:JSON.parse(data)});setImmediate(()=>{child.stdout.emit('data',Buffer.from(JSON.stringify(reply)));child.emit('close',0);});}};return child;};}

test('the helper runs only on Windows with a matching hash',async()=>{
  const {dir,manifest}=helperDir();
  await assert.rejects(new SystemHost({resources:dir,manifest,platform:'linux',arch:'x64'}).call({action:'status'}),/64-bit Windows/);
  const tampered={...manifest,files:[{...manifest.files[0],sha256:'0'.repeat(64)}]};
  await assert.rejects(new SystemHost({resources:dir,manifest:tampered,platform:'win32',arch:'x64',spawnProcess:fakeSpawn({ok:true,data:{}})}).call({action:'status'}),/integrity/);
  await assert.rejects(new SystemHost({resources:dir,manifest:null,platform:'win32',arch:'x64'}).call({action:'status'}),/64-bit Windows/);
});

test('the helper protocol passes data and plain errors through',async()=>{
  const {dir,manifest}=helperDir();const seen=[];
  const host=new SystemHost({resources:dir,manifest,platform:'win32',arch:'x64',spawnProcess:fakeSpawn({ok:true,data:{volume:{level:5}}},seen)});
  assert.deepEqual(await host.call({action:'status'}),{volume:{level:5}});
  assert.equal(seen[0].options.shell,false);assert.equal(seen[0].options.windowsHide,true);assert.match(seen[0].binary,/TalbySystemHost\.exe$/);
  const failing=new SystemHost({resources:dir,manifest,platform:'win32',arch:'x64',spawnProcess:fakeSpawn({ok:false,error:{code:'focus_changed',message:'You switched windows.',mayHaveRun:false}})});
  await assert.rejects(failing.call({action:'type'}),e=>e.code==='focus_changed'&&e.notStarted===true&&e.message==='You switched windows.');
  const garbage=new SystemHost({resources:dir,manifest,platform:'win32',arch:'x64',spawnProcess:fakeSpawn({nope:1})});
  await assert.rejects(garbage.call({action:'status'}),/invalid result/);
});
test('the first helper call waits for a cold Windows start, later calls keep the quick timeout',async t=>{
  const {dir,manifest}=helperDir();
  let delay=60;const slow=(binary,args,options)=>{const child=fakeSpawn({ok:true,data:{done:true}})(binary,args,options);const end=child.stdin.end;child.stdin.end=data=>setTimeout(()=>end(data),delay);return child;};
  const host=new SystemHost({resources:dir,manifest,platform:'win32',arch:'x64',spawnProcess:slow,timeout:30,coldTimeout:500});
  assert.deepEqual(await host.call({action:'status'}),{done:true});
  await assert.rejects(host.call({action:'status'}),/did not respond in time/);
  delay=0;assert.deepEqual(await host.call({action:'status'}),{done:true});
});
test('a caller’s own short limit still gets the cold-start allowance on the first call',async()=>{
  const {dir,manifest}=helperDir();
  let delay=60;const slow=(binary,args,options)=>{const child=fakeSpawn({ok:true,data:{done:true}})(binary,args,options);const end=child.stdin.end;child.stdin.end=data=>setTimeout(()=>end(data),delay);return child;};
  const host=new SystemHost({resources:dir,manifest,platform:'win32',arch:'x64',spawnProcess:slow,timeout:30,coldTimeout:500});
  assert.deepEqual(await host.call({action:'apps'},{timeout:20}),{done:true});
  await assert.rejects(host.call({action:'apps'},{timeout:20}),/did not respond in time/);
});
test('disk space is answered on the device, with a nudge only when it is low',async()=>{
  const {parseSystemCommand,runSystemAction,diskMessage}=require('../src/core/system-controls.cjs');
  for(const t of ['how much disk space do i have','is my disk full','am i running out of space','how much space is left on my laptop','free space'])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'disk'},t);
  for(const t of ['disk cleanup','free up space','open storage settings'])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'settings',page:'storage'},t);
  assert.equal(diskMessage({drive:'C:',free:120e9,total:512e9}),'You have 120 GB free on C:, out of 512 GB (23% free).');
  assert.match(diskMessage({drive:'C:',free:3.2e9,total:256e9}),/^You have 3\.2 GB free on C:.*very low.*Open storage settings/);
  assert.match(diskMessage({drive:'C:',free:30e9,total:256e9}),/getting low/);
  assert.equal(diskMessage(null),'Windows did not report the free space.');
  const r=await runSystemAction({type:'system',control:'disk'},{diskSpace:async()=>({drive:'C:',free:50e9,total:100e9})});
  assert.equal(r.message,'You have 50 GB free on C:, out of 100 GB (50% free).');assert.equal(r.evidence.state,'verified');
  const real=await runSystemAction({type:'system',control:'disk'},{});assert.match(real.message,/^You have /);
});
test('dark mode switches for real, reads back, and can be undone',async()=>{
  const {parseSystemCommand,runSystemAction,describeControl}=require('../src/core/system-controls.cjs');
  for(const [t,state] of [['turn on dark mode','on'],['dark mode','on'],['dark mode off','off'],['turn off dark mode','off'],['light mode','off'],['switch to light theme','off'],['turn off light mode','on'],['make windows dark','on']])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'dark-mode',state},t);
  assert.deepEqual(parseSystemCommand('dark mode settings'),{type:'system',control:'settings',page:'colors'});
  assert.notEqual(parseSystemCommand('make the screen darker')?.control,'dark-mode');
  const calls=[];const host={call:async p=>{calls.push(p);return {dark:p.dark,before:false,verified:true};}};
  const r=await runSystemAction({type:'system',control:'dark-mode',state:'on'},{host});
  assert.deepEqual(calls,[{action:'theme',dark:true}]);assert.equal(r.message,'Dark mode is on. Say “Light mode” to switch back.');
  assert.deepEqual(r.undo,{type:'system',control:'dark-mode',state:'off'});assert.equal(r.evidence.state,'verified');
  const same=await runSystemAction({type:'system',control:'dark-mode',state:'off'},{host});
  assert.equal(same.message,'Dark mode was already off.');assert.equal(same.undo,undefined);
  assert.equal(describeControl({type:'system',control:'dark-mode',state:'on'}),'Switch dark mode on');
});
test('“Turn off the screen” asks the helper and says how to wake it',async()=>{
  const {parseSystemCommand,runSystemAction}=require('../src/core/system-controls.cjs');
  for(const t of ['turn off the screen','screen off','turn off my monitor','turn the display off'])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'screen-off'},t);
  assert.equal(parseSystemCommand('turn off the computer'),null);
  const calls=[];const r=await runSystemAction({type:'system',control:'screen-off'},{host:{call:async p=>{calls.push(p);return {requested:true};}}});
  assert.deepEqual(calls,[{action:'screen-off'}]);assert.equal(r.evidence.state,'handoff');assert.match(r.message,/Move the mouse or press a key/);
});
test('“Change my wallpaper” opens Background settings',()=>{
  const {parseSystemCommand}=require('../src/core/system-controls.cjs');
  for(const t of ['change wallpaper','change desktop background','wallpaper settings'])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'settings',page:'background'},t);
});
test('every new system answer passes the result check the app runs',async()=>{
  const {validateActionResult}=require('../src/core/action-registry.cjs');const {runSystemAction}=require('../src/core/system-controls.cjs');
  const host={call:async p=>p.action==='theme'?{dark:p.dark,before:!p.dark}:{requested:true}};
  for(const a of [{type:'system',control:'screen-off'},{type:'system',control:'dark-mode',state:'on'},{type:'system',control:'disk'},{type:'system',control:'memory'},{type:'system',control:'windows-version'},{type:'system',control:'ip'},{type:'system',control:'computer-name'},{type:'system',control:'uptime'},{type:'system',control:'health'},{type:'system',control:'settings',page:'airplane'},{type:'system',control:'settings',page:'background'}]){
    const {undo,...result}=await runSystemAction(a,{host,openSettings:async()=>{},pcInfo:{sleep:async()=>{}}});
    assert.doesNotThrow(()=>validateActionResult('system',result,a),a.control);
  }
});

test('Pages Windows keeps for the person: startup apps, hotspot, hidden files, uninstalling and temporary files open with what to click',async()=>{
  const cases=[['Which apps start with Windows','startup','ms-settings:startupapps',/Impact/],['Stop apps from starting with Windows','startup','ms-settings:startupapps',/Startup apps/],['Turn on hotspot','hotspot','ms-settings:network-mobilehotspot',/doesn’t let apps switch it/],['Share my internet with my phone','hotspot','ms-settings:network-mobilehotspot',/password/],
    ['Show me hidden files','hidden-files','ms-settings:developers',/Show hidden and system files/],['Uninstall Spotify','uninstall','ms-settings:appsfeatures',/Uninstall\. Windows asks you to confirm/],['Remove the app Zoom','uninstall','ms-settings:appsfeatures',/Installed apps/],['Delete temporary files','temp-files','ms-settings:storagesense',/Temporary files/],
    ['Open settings for display','display','ms-settings:display',/Display/],['Open startup apps settings','startup','ms-settings:startupapps',/Startup apps/]];
  for(const [said,page,uri,message] of cases){
    const a=parseSystemCommand(said.toLowerCase());assert.deepEqual(a,{type:'system',control:'settings',page},said);
    const opened=[];const r=await runSystemAction(validateSystemStep(a),{openSettings:async u=>opened.push(u)});
    assert.deepEqual(opened,[uri],said);assert.match(r.message,message,said);assert.equal(r.evidence.state,'handoff');
  }
  for(const t of ['uninstall it','get rid of it','remove this'])assert.notEqual(parseSystemCommand(t)?.page,'uninstall',t);
});

test('Screen recording opens Snipping Tool’s recorder; “keep my PC awake” takes a time and stops on request',async()=>{
  for(const t of ['record my screen','start a screen recording','screen record'])assert.deepEqual(parseSystemCommand(t),{type:'system',control:'settings',page:'screen-record'},t);
  const opened=[];const r=await runSystemAction({type:'system',control:'settings',page:'screen-record'},{openSettings:async u=>opened.push(u)});
  assert.match(opened[0],/^ms-screenclip:\/\/capture\/video\?enabledModes=RecordAllModes&auto-save&user-agent=Talby$/);assert.match(r.message,/Screen Recordings/);
  for(const [t,minutes] of [['keep my screen on',60],['keep my pc awake for 2 hours',120],['turn off sleep for 2 hours',120],["don't let my computer sleep",60],['keep the screen on for 30 minutes',30],['keep screen on for half an hour',30],['keep my laptop awake for an hour',60],['let my pc sleep',0],['stop keeping my pc awake',0]])
    assert.deepEqual(parseSystemCommand(t),{type:'system',control:'keep-awake',minutes},t);
  assert.equal(parseSystemCommand('keep awake for 13 hours').type,'clarify');
  assert.deepEqual(validateSystemStep({type:'system',control:'keep-awake',minutes:90}),{type:'system',control:'keep-awake',minutes:90});
  for(const bad of [{minutes:-1},{minutes:721},{minutes:1.5},{},{minutes:5,page:'x'}])assert.throws(()=>validateSystemStep({type:'system',control:'keep-awake',...bad}));
});

test('Keep-awake results pass Talby’s result check, and only keep-awake may report its own state',()=>{
  const {validateActionResult}=require('../src/core/action-registry.cjs');const a={type:'system',control:'keep-awake',minutes:60};
  for(const state of ['verified','unchanged'])validateActionResult('system',{message:'ok',kind:'system',evidence:{state,method:'local-state'}},a);
  assert.throws(()=>validateActionResult('system',{message:'ok',kind:'system',evidence:{state:'verified',method:'system-read-back'}},a));
  assert.throws(()=>validateActionResult('system',{message:'ok',kind:'system',evidence:{state:'verified',method:'local-state'}},{type:'system',control:'mute'}));
});

test('Round 21: everyday Settings requests open the exact page and say what to click there',async()=>{
  const cases=[['turn on battery saver','battery-saver','ms-settings:batterysaver'],['what apps are using my battery','battery-use','ms-settings:batterysaver-usagedetails'],['make my cursor bigger','pointer','ms-settings:easeofaccess-mousepointer'],['turn on magnifier','magnifier','ms-settings:easeofaccess-magnifier'],['turn on narrator','narrator','ms-settings:easeofaccess-narrator'],['turn on high contrast','contrast','ms-settings:easeofaccess-highcontrast'],['change refresh rate','display-advanced','ms-settings:display-advanced'],['turn on hdr','hdr','ms-settings:display-hdr'],['switch audio to headphones','sound-output','ms-settings:sound'],['test my microphone','sound-output','ms-settings:sound'],['check for driver updates','driver-updates','ms-settings:windowsupdate-optionalupdates'],['show my wifi password','wifi-networks','ms-settings:network-wifisettings'],['forget this wifi network','wifi-networks','ms-settings:network-wifisettings'],['reset my network','network-reset','ms-settings:network-advancedsettings'],['run a virus scan','security','ms-settings:windowsdefender'],['check my firewall','security','ms-settings:windowsdefender'],['change my password','sign-in','ms-settings:signinoptions'],['turn on windows hello','sign-in','ms-settings:signinoptions'],['add a new user','other-users','ms-settings:otherusers'],['turn on clipboard sync','clipboard','ms-settings:clipboard'],['back up my files','backup','ms-settings:backup'],['record the last 30 seconds','game-bar','ms-settings:gaming-gamebar'],['show file extensions','hidden-files','ms-settings:developers'],['change my time zone','time','ms-settings:dateandtime'],['add a keyboard layout','language','ms-settings:regionlanguage'],['change my mouse speed','mouse','ms-settings:mousetouchpad'],['rotate my screen','display','ms-settings:display']];
  for(const [said,page,uri] of cases){
    const a=parseSystemCommand(said);assert.deepEqual(a,{type:'system',control:'settings',page},said);
    const opened=[];const r=await runSystemAction(validateSystemStep(a),{openSettings:async u=>opened.push(u)});
    assert.deepEqual(opened,[uri],said);assert.match(r.message,/^Opened .+ in Windows Settings\./,said);assert.equal(r.evidence.method,'system-settings-uri');
  }
  assert.match((await runSystemAction({type:'system',control:'settings',page:'network-reset'},{openSettings:async()=>{}})).message,/save your work first/);
});

test('Is my PC 64-bit and what is my MAC address are read from Windows itself',async()=>{
  const {parsePcInfo,runPcInfo}=require('../src/core/pc-info.cjs');
  for(const t of ['is pc 64 bit','is computer 64-bit or 32-bit','do i have 64 bit windows','what system type is this'])assert.deepEqual(parsePcInfo(t),{type:'system',control:'architecture'},t);
  for(const t of ['what is mac address','mac address',"what's mac address"])assert.deepEqual(parsePcInfo(t),{type:'system',control:'mac'},t);
  assert.match((await runPcInfo('architecture',{os:{arch:()=>'x64'}})).message,/^This PC runs 64-bit Windows\. Choose the 64-bit \(x64\) download/);
  assert.match((await runPcInfo('architecture',{os:{arch:()=>'arm64'}})).message,/64-bit Windows on an ARM processor/);
  const os={networkInterfaces:()=>({'Wi-Fi':[{internal:false,mac:'a4:5e:60:01:02:03'}],Loopback:[{internal:true,mac:'00:00:00:00:00:00'}],Ethernet:[{internal:false,mac:'00:11:22:33:44:55'}]})};
  const r=await runPcInfo('mac',{os});assert.match(r.message,/^This PC’s MAC address is A4-5E-60-01-02-03 \(Wi-Fi\)\. Other adapters: 00-11-22-33-44-55 \(Ethernet\)\./);assert.equal(r.evidence.state,'verified');
  assert.match((await runPcInfo('mac',{os:{networkInterfaces:()=>({})}})).message,/No network adapter is connected/);
});

test('Graphics card and battery health come from Windows’ own tools and pass the result check',async()=>{
  const {parsePcInfo,runPcInfo}=require('../src/core/pc-info.cjs');const {validateActionResult}=require('../src/core/action-registry.cjs');
  const ok=(control,r)=>validateActionResult('system',{...r,kind:'system'},{type:'system',control});
  for(const t of ['what graphics card do i have','which gpu does pc have','how much vram do i have'])assert.deepEqual(parsePcInfo(t),{type:'system',control:'gpu'},t);
  for(const t of ['check battery health','how healthy is battery','does battery need replacing','battery report'])assert.deepEqual(parsePcInfo(t),{type:'system',control:'battery-health'},t);
  const calls=[];const gpu=await runPcInfo('gpu',{run:async(file,args)=>{calls.push([file,args]);return JSON.stringify([{Name:'Microsoft Basic Display Adapter',DriverVersion:'10.0'},{Name:'NVIDIA GeForce RTX 4060 ',DriverVersion:'32.0.15.6094'}]);}});
  assert.equal(gpu.message,'This PC’s graphics: NVIDIA GeForce RTX 4060 (driver 32.0.15.6094). For its video memory, open Task Manager > Performance > GPU.');assert.match(calls[0][0],/powershell\.exe$/);ok('gpu',gpu);
  await assert.rejects(runPcInfo('gpu',{run:async()=>'[]'}),/Display adapters/);
  const report=x=>runPcInfo('battery-health',{run:async()=>'',readFile:async()=>x,tempFile:'t.xml'});
  const worn=await report('<BatteryReport><Batteries><Battery><DesignCapacity>56000</DesignCapacity><FullChargeCapacity>41440</FullChargeCapacity><CycleCount>412</CycleCount></Battery></Batteries></BatteryReport>');
  assert.equal(worn.message,'Your battery holds 74% of the charge it held when new (41 of 56 Wh), after 412 charge cycles. It’s worn: expect noticeably shorter battery life than when new.');ok('battery-health',worn);
  assert.match((await report('<DesignCapacity>50000</DesignCapacity><FullChargeCapacity>48000</FullChargeCapacity>')).message,/96%.*That’s healthy\./);
  const none=await report('<BatteryReport><Batteries/></BatteryReport>');assert.match(none.message,/no battery/);ok('battery-health',none);
  await assert.rejects(report(''),/couldn’t produce a battery report/);
  const failing=count=>runPcInfo('battery-health',{run:async(f)=>{if(/powercfg/.test(f))throw new Error('no battery');return count;},readFile:async()=>'',tempFile:'t.xml'});
  const desktop=await failing('0\r\n');assert.match(desktop.message,/no battery/);ok('battery-health',desktop);
  await assert.rejects(failing('1'),/couldn’t produce a battery report/);
});

test('Screen resolution is read from the displays Windows reports, and Caps Lock is read and set for real',async()=>{
  const {parsePcInfo,runPcInfo}=require('../src/core/pc-info.cjs');
  const ok=(control,r,extra={})=>validateActionResult('system',{...r,kind:'system'},{type:'system',control,...extra});
  for(const t of ['what\'s my screen resolution','what resolution is my monitor','how many monitors do i have','what\'s my refresh rate'])assert.deepEqual(parseIntent(t),{type:'system',control:'screen'},t);
  assert.deepEqual(parseIntent('change my screen resolution'),{type:'system',control:'settings',page:'display'});
  const one=await runPcInfo('screen',{displays:async()=>[{size:{width:1707,height:960},scaleFactor:1.5,displayFrequency:143.9,internal:true}]});
  assert.equal(one.message,'Your screen is 2561 × 1440 at 144 Hz, scaled to 150%. To change it, say “Change my screen resolution”.');ok('screen',one);
  const two=await runPcInfo('screen',{displays:async()=>[{size:{width:1920,height:1080},scaleFactor:1,displayFrequency:60,internal:true},{size:{width:2560,height:1440},scaleFactor:1,displayFrequency:0,label:'DELL U2723QE'}]});
  assert.match(two.message,/^You have 2 screens\. Built-in screen: 1920 × 1080 at 60 Hz, scaled to 100%\. DELL U2723QE: 2560 × 1440, scaled to 100%\./);
  await assert.rejects(runPcInfo('screen',{displays:async()=>[]}),/didn’t report a screen/);
  for(const [t,state] of [['turn on caps lock','on'],['Turn off caps lock','off'],['caps lock off','off'],['disable caps lock','off']])assert.deepEqual(parseIntent(t),{type:'system',control:'caps-lock',state},t);
  for(const t of ['is caps lock on','why is everything typing in capitals','why am i typing in all caps'])assert.deepEqual(parseIntent(t),{type:'system',control:'caps-lock'},t);
  assert.throws(()=>validateSystemStep({type:'system',control:'caps-lock',state:'maybe'}),/on or off/);
  const host=(on,before)=>({calls:[],async call(p){this.calls.push(p);return {on,before};}});
  let h=host(false,true);const off=await runSystemAction({type:'system',control:'caps-lock',state:'off'},{host:h});
  assert.deepEqual(h.calls[0],{action:'caps-lock',state:'off'});assert.equal(off.message,'Caps Lock is off.');assert.deepEqual(off.undo,{type:'system',control:'caps-lock',state:'on'});ok('caps-lock',off,{state:'off'});
  const same=await runSystemAction({type:'system',control:'caps-lock',state:'off'},{host:host(false,false)});assert.equal(same.message,'Caps Lock was already off.');assert.equal(same.undo,undefined);
  const read=await runSystemAction({type:'system',control:'caps-lock'},{host:host(true,true)});assert.match(read.message,/^Caps Lock is on, so letters come out in CAPITALS/);ok('caps-lock',read);
  const stuck=await runSystemAction({type:'system',control:'caps-lock',state:'off'},{host:host(true,true)});assert.match(stuck.message,/still reads on/);ok('caps-lock',stuck,{state:'off'});
  await assert.rejects(runSystemAction({type:'system',control:'caps-lock'},{host:host(undefined,undefined)}),/didn’t report Caps Lock/);
});

test('“What’s my username?” is read from Windows',async()=>{
  const {runPcInfo}=require('../src/core/pc-info.cjs');
  for(const t of ['what\'s my username','who am i logged in as','What’s my user name?'])assert.deepEqual(parseIntent(t),{type:'system',control:'username'},t);
  const r=await runPcInfo('username',{os:{userInfo:()=>({username:'mike'}),hostname:()=>'DESKTOP-1'}});
  assert.equal(r.message,'You’re signed in to Windows as “mike” on DESKTOP-1.');validateActionResult('system',{...r,kind:'system'},{type:'system',control:'username'});
  await assert.rejects(runPcInfo('username',{os:{userInfo:()=>{throw new Error('x');}}}),/didn’t report/);
});

test('“Will my battery last until six?” gets a yes or a no (CAT-A385)',()=>{
  const {batteryNeed}=require('../src/core/system-controls.cjs'),at=(h,m=0)=>new Date(2026,11,22,h,m);
  for(const [said,now,minutes] of [['will battery last until 6',at(14),240],['will battery last until 6',at(20),600],['will laptop last until 6 am',at(20),600],['will battery make it to 5:30 pm',at(14),210],['will battery last until 6 pm',at(2),null],
    ['will laptop last 2 hours',at(14),120],['will battery last another hour',at(14),60],['will battery last until midnight',at(23,30),30],['will battery last until 18:15',at(18),15],['will battery last until 25',at(14),null],['will it last until midnight',at(14),null]])
    assert.equal(batteryNeed(said,now),minutes,said);
  const b=(minutesLeft,more={})=>batteryMessage({present:true,percent:40,pluggedIn:false,charging:false,minutesLeft,...more},120,at(14));
  assert.equal(b(180),'Yes. At this pace it lasts about 3 h, until 17:00.');
  assert.match(b(125),/^It will be close\. At this pace it lasts about 2 h 5 min, until 16:05\./);
  assert.match(b(60),/^No, better plug it in\./);
  assert.match(b(null),/hasn’t worked out how long/);assert.match(b(null,{pluggedIn:true}),/^Yes, as long as it stays plugged in/);
  assert.match(batteryMessage({present:false},120),/no battery/);
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  assert.deepEqual(interpretRequest('Will my battery last another two hours?'),{type:'system',control:'battery',minutes:120});
  assert.deepEqual(interpretRequest('When will my battery die?'),{type:'system',control:'battery'});
  // Said out loud now, instead of opening a Settings page to read it from.
  assert.deepEqual(interpretRequest('How long will my battery last?'),{type:'system',control:'battery'});
  assert.equal(interpretRequest('How long does a car battery last?').type,'ai');
  assert.throws(()=>validateSystemStep({type:'system',control:'battery',minutes:0}));
});
