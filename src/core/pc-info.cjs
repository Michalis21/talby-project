'use strict';
// "How much RAM do I have?", "What version of Windows is this?", "Is my internet working?", "Why is my
// computer slow?": answered on this PC from the operating system's own numbers, in well under a second,
// instead of a guess from the AI. Only the internet check sends anything: one request to the same address
// Windows itself uses to test the connection.

const INFO_CONTROLS=Object.freeze(['memory','windows-version','ip','computer-name','uptime','cpu','internet','health','architecture','mac','gpu','battery-health','screen','username']);
const CONNECT_TEST='http://www.msftconnecttest.com/connecttest.txt';
const CONNECT_TEXT='Microsoft Connect Test';

// s: the folded request with "my/the/this" already removed (see system-controls.cjs).
function parsePcInfo(s){
  const out=control=>({type:'system',control});
  if(/^(?:how much (?:ram|memory)(?: do i have| have i got| does (?:pc|computer|laptop) have| is (?:free|used|left|in use))?|(?:what(?:'s| is) )?(?:ram|memory)(?: usage| size| use)?|check (?:ram|memory)(?: usage)?|how much (?:ram|memory) is (?:being )?used|is (?:my )?(?:ram|memory) full|ποση (?:μνημη|ram) (?:εχω|εχει))$/.test(s))return out('memory');
  if(/^(?:what|which) (?:version of )?windows(?: version)?(?: do i have| am i (?:on|running|using)| is (?:this|it|installed)| is on (?:pc|computer|laptop))?$|^(?:what(?:'s| is) )?(?:windows|os|operating system) version$|^(?:what|which) (?:os|operating system)(?: do i have| am i (?:on|running|using)| is this)?$|^(?:am i on|do i have|is this) windows (?:10|11)$|^(?:check|show)(?: me)? windows version$|^winver$|^ποια (?:εκδοση )?windows (?:εχω|εχει)$/.test(s))return out('windows-version');
  if(/^(?:what(?:'s| is) )?(?:(?:local|ip|lan|internal) )*(?:ip|ip address|address on (?:network|wi-?fi))$|^(?:show|find|check|tell me)(?: me)? (?:local )?ip(?: address)?$|^what is (?:pc's|computer's|laptop's) ip(?: address)?$|^ποια (?:ειναι )?(?:η )?(?:διευθυνση )?ip (?:μου)?$/.test(s))return out('ip');
  if(/^(?:what(?:'s| is) )?(?:(?:pc|computer|laptop|device)(?:'s)? name|name of (?:pc|computer|laptop))$|^what is (?:pc|computer|laptop|device) called$|^(?:show|tell me)(?: me)? (?:pc|computer|device) name$/.test(s))return out('computer-name');
  if(/^how long (?:has|have) (?:pc|computer|laptop|it|windows) been (?:on|running|up)(?: for)?$|^(?:when did i last restart|when was (?:pc|computer|laptop) (?:last )?restarted|(?:system |pc )?uptime)$/.test(s))return out('uptime');
  if(/^(?:check|show|what(?:'s| is))(?: me)? (?:cpu|processor)(?: usage| load| use)?$|^how (?:busy|hard) is (?:cpu|processor|computer|pc)(?: working)?$|^(?:cpu|processor) (?:usage|load)$|^(?:what|which) (?:cpu|processor)(?: do i have| does (?:pc|computer|laptop) have)?$/.test(s))return out('cpu');
  if(/^(?:what(?:'s| is)|which|show me|check) (?:my |the )?(?:wi-?fi|network|internet)(?: (?:status|connection|name))?$|^wi-?fi status$|^which (?:wi-?fi|network) am i (?:on|connected to|using)$|^(?:is|are) (?:internet|wi-?fi|connection|network|i)(?: connection)? (?:working|connected|online|down|ok|okay)$|^am i (?:online|connected)(?: to (?:internet|wi-?fi))?$|^(?:check|test)(?: internet| connection| network| wi-?fi)(?: connection)?$|^do i have internet(?: access| connection)?$|^(?:is|are) (?:internet|wi-?fi) (?:working|down)$|^how (?:fast |good )?is (?:internet|connection|wi-?fi)(?: connection)?(?: today| right now)?$|^(?:run|do) (?:a |an )?(?:speed ?test|internet speed test|internet test)$|^(?:internet )?speed ?test$|^εχω (?:ιντερνετ|internet)$|^δουλευει το (?:ιντερνετ|internet|wi-?fi)$/.test(s))return out('internet');
  if(/^why is (?:pc|computer|laptop|windows|it) (?:so |being |running )?(?:slow|sluggish|laggy|lagging|freezing)(?: today| right now| lately)?$|^(?:pc|computer|laptop|windows) is (?:so |really |very )?(?:slow|sluggish|laggy|lagging)$|^is (?:pc|computer|laptop|windows) (?:so |really |very )?(?:slow|sluggish|laggy|lagging|freezing)(?: today| right now| lately)?$|^(?:check|how is|how's)(?: health of)? (?:pc|computer|laptop)(?: health| doing| running)?$|^(?:pc|computer|system) (?:health|check|health check)$|^(?:speed up|make (?:pc|computer|laptop) faster)$|^what(?:'s| is) (?:slowing (?:down )?(?:pc|computer|laptop)(?: down)?|using (?:all )?(?:my |the )?(?:memory|ram)|eating (?:my )?(?:memory|ram))$|^(?:which|what) (?:app|apps|program|programs|process|processes) (?:is |are )?(?:using|uses|use|taking|takes|eating) (?:up )?(?:the )?most (?:of my )?(?:memory|ram|cpu)$|^what(?:'s| is) using the most (?:memory|ram|cpu)$|^γιατι (?:ειναι )?αργος ο υπολογιστης$/.test(s))return out('health');
  if(/^how much (?:ram|memory) (?:am i using|is (?:being used|in use))$/.test(s))return out('memory');
  if(/^(?:what(?:'s| is) |which (?:app|program|process) is |what (?:app|program|process) is )?(?:using|eating|hogging|taking(?: up)?|draining)(?: up)? (?:(?:all |most |most of )?(?:pc |computer |laptop )?)?(?:cpu|ram|memory|resources|processor)$|^which (?:app|program|process)(?:es)? (?:uses?|is using|takes?) (?:the )?most (?:cpu|ram|memory)$|^what(?:'s| is) using (?:pc|computer|laptop)(?: resources)?$/.test(s))return out('health');
  if(/^(?:is (?:pc|computer|laptop|windows|it) (?:64|32)[- ]?bit|(?:is|are) (?:pc|computer|laptop|windows) (?:64|32)[- ]?bit or (?:64|32)[- ]?bit|(?:do i have|am i (?:on|running)) (?:64|32)[- ]?bit(?: windows)?|(?:what|which) (?:system type|architecture|bit version)(?: do i have| is (?:pc|computer|this))?|(?:is (?:pc|computer|it) )?(?:64|32)[- ]?bit or (?:64|32)[- ]?bit)$/.test(s))return out('architecture');
  if(/^(?:what(?:'s| is) )?(?:pc's |computer's |laptop's |wi-?fi |network )?mac(?: address)?$|^(?:show|find|tell me)(?: me)? (?:pc's |computer's )?mac address$|^what is (?:pc's|computer's|laptop's) mac address$/.test(s))return out('mac');
  if(/^(?:what|which) (?:graphics card|gpu|video card|graphics)(?: do i have| does (?:pc|computer|laptop) have| is (?:in )?(?:pc|computer|this))?$|^(?:what(?:'s| is) )?(?:graphics card|gpu|video card)(?: model| name| driver(?: version)?)?$|^how much (?:vram|video memory|graphics memory)(?: do i have)?$/.test(s))return out('gpu');
  if(/^(?:check |what(?:'s| is) |how(?:'s| is) )?battery (?:health|condition|wear|capacity)$|^how (?:healthy|good|worn) is battery$|^(?:is|does) battery (?:need replacing|worn out|degraded|dying)$|^(?:battery report|battery cycle count)$/.test(s))return out('battery-health');
  if(/^(?:what(?:'s| is) )?(?:screen|display|monitor)(?:'s)? (?:resolution|refresh rate|hz|scaling|scale|size)$|^(?:what|which) (?:resolution|refresh rate|scaling)(?: is| does)?(?: (?:screen|display|monitor|it))?(?: (?:set to|running at|using|have))?$|^(?:what resolution|how many hertz|how many hz) is (?:screen|display|monitor)$|^how many (?:monitors|screens|displays)(?: do i have| are (?:connected|plugged in))?$|^(?:check|show)(?: me)? (?:screen|display|monitor) (?:resolution|refresh rate|settings info)$|^(?:screen|display) resolution$|^(?:what(?:'s| is) )?(?:refresh rate|display scaling|screen scaling)$/.test(s))return out('screen');
  if(/^(?:what(?:'s| is) )?(?:windows |pc |computer )?(?:user ?name|user account|account name)(?: on (?:pc|computer|this pc))?$|^who am i (?:logged|signed) in as$|^which (?:user|account) am i (?:using|logged in as|signed in as)$/.test(s))return out('username');
  return null;
}

function gigabytes(bytes){const gb=bytes/1073741824;return gb>=10?Math.round(gb)+' GB':gb>=1?(Math.round(gb*10)/10)+' GB':Math.round(bytes/1048576)+' MB';}
function duration(seconds){
  const d=Math.floor(seconds/86400),h=Math.floor(seconds%86400/3600),m=Math.floor(seconds%3600/60);
  const part=(n,w)=>n+' '+w+(n===1?'':'s');
  return d?part(d,'day')+(h?' and '+part(h,'hour'):''):h?part(h,'hour')+(m?' and '+part(m,'minute'):''):part(Math.max(1,m),'minute');
}
// Node reports Windows 11 as "Windows 10" because the kernel version stayed 10.0; build 22000 and later is 11.
function windowsName(os){
  const release=String(os.release?.()||''),build=Number(release.split('.')[2])||0,raw=String(os.version?.()||'');
  if(os.platform?.()!=='win32')return {name:[os.type?.()==='Darwin'?'macOS':os.type?.(),release].filter(Boolean).join(' ')||'this operating system',build:0};
  const name=(build>=22000?raw.replace(/Windows 10/,'Windows 11'):raw)||'Windows';
  return {name,build};
}
function localAddresses(os){
  const list=[];for(const [name,entries] of Object.entries(os.networkInterfaces?.()||{}))for(const e of entries||[])
    if(e&&!e.internal&&(e.family==='IPv4'||e.family===4)&&!/^169\.254\./.test(e.address))list.push({name,address:e.address});
  // Wi-Fi and Ethernet first; virtual adapters (Hyper-V, VPN, WSL) last.
  return list.sort((a,b)=>Number(/vethernet|virtual|vmware|vbox|hyper-v|wsl|loopback|tailscale|zerotier/i.test(a.name))-Number(/vethernet|virtual|vmware|vbox|hyper-v|wsl|loopback|tailscale|zerotier/i.test(b.name)));
}
// CPU busy share over a short window, from the operating system's own counters.
async function cpuBusy(os,{wait=400,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  const sum=()=>os.cpus().reduce((t,c)=>{const v=c.times;t.idle+=v.idle;t.all+=v.user+v.nice+v.sys+v.idle+v.irq;return t;},{idle:0,all:0});
  const a=sum();await sleep(wait);const b=sum();const all=b.all-a.all;
  return all>0?Math.max(0,Math.min(100,Math.round((1-(b.idle-a.idle)/all)*100))):null;
}
async function checkInternet({fetch,signal,now=()=>performance.now()}){
  if(typeof fetch!=='function')return {ok:false,reason:'unavailable'};
  const begun=now();
  try{
    const res=await fetch(CONNECT_TEST,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000),cache:'no-store'});
    const text=await res.text();const ms=Math.round(now()-begun);
    if(res.ok&&text.trim()===CONNECT_TEXT)return {ok:true,ms};
    return {ok:false,reason:'portal',ms};
  }catch(error){if(signal?.aborted)throw error;return {ok:false,reason:'offline'};}
}

// Windows' own tools by full path (never a PATH lookup), with no shell and a time limit.
function runTool(file,args,{signal,timeout=8000}={}){
  const {execFile}=require('node:child_process'),path=require('node:path');
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32',file);
  return new Promise((resolve,reject)=>{execFile(exe,args,{timeout,signal,windowsHide:true,shell:false,maxBuffer:4*1024*1024},(error,stdout)=>error?reject(error):resolve(String(stdout)));});
}
// "Why is my PC slow?" names the apps holding the memory, from Windows' own process list (tasklist, built in).
// Processes of one app are added together (Talby counts itself honestly); Windows' own services are left out because closing them is not the fix.
const FRIENDLY={chrome:'Chrome',msedge:'Edge',firefox:'Firefox',brave:'Brave',opera:'Opera','ms-teams':'Teams',teams:'Teams',code:'VS Code',outlook:'Outlook',olk:'Outlook',winword:'Word',excel:'Excel',powerpnt:'PowerPoint',spotify:'Spotify',discord:'Discord',slack:'Slack',zoom:'Zoom',steam:'Steam',explorer:'File Explorer',photoshop:'Photoshop',figma:'Figma',notion:'Notion',onedrive:'OneDrive',whatsapp:'WhatsApp',obs64:'OBS',talby:'Talby',electron:'Talby',talbysystemhost:'Talby',talbydesktophost:'Talby'};
const SYSTEM_PROCS=new Set(['system','system idle process','registry','memory compression','svchost','csrss','smss','wininit','winlogon','services','lsass','dwm','fontdrvhost','sihost','ctfmon','taskhostw','runtimebroker','searchhost','startmenuexperiencehost','textinputhost','shellexperiencehost','msmpeng','nissrv','securityhealthservice','spoolsv','audiodg','conhost','dllhost','wmiprvse','tasklist','smartscreen','lsaiso','wudfhost','unsecapp','searchindexer','widgets','widgetservice','phoneexperiencehost','gamebar','crashpad_handler']);
function largest(rows,limit){
  const sum=new Map();
  for(const [image,bytes] of rows){const name=image.replace(/\.exe$/i,''),key=name.toLowerCase();if(!name||!Number.isFinite(bytes)||bytes<=0||SYSTEM_PROCS.has(key))continue;const label=FRIENDLY[key]||name.charAt(0).toUpperCase()+name.slice(1);sum.set(label,(sum.get(label)||0)+bytes);}
  return [...sum].map(([name,bytes])=>({name,bytes})).sort((a,b)=>b.bytes-a.bytes).slice(0,limit);
}
function topMemory(csv,limit=3){
  return largest(String(csv).split(/\r?\n/).map(line=>line.match(/"([^"]*)"/g)).filter(c=>c&&c.length>=5).map(c=>[c[0].slice(1,-1),1024*+c[4].slice(1,-1).replace(/[^\d]/g,'')]),limit);
}
// Task Manager's Memory column is each process's private working set. tasklist counts shared pages again for every process,
// which overstates any app made of several processes (browsers, Teams, Talby itself), so it is only the fallback.
const PRIVATE_QUERY="Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property Name,WorkingSetPrivate | ForEach-Object { $_.Name + '|' + $_.WorkingSetPrivate }";
function privateMemory(out,limit=3){
  return largest(String(out).split(/\r?\n/).map(line=>line.trim().match(/^(.+?)(?:#\d+)?\|(\d+)$/)).filter(m=>m&&!/^(_Total|Idle)$/i.test(m[1])).map(m=>[m[1],+m[2]]),limit);
}
async function memoryLeaders(run,{signal,patience=1800}={}){
  const gone=error=>{if(signal?.aborted)throw error;return [];};
  const quick=run('tasklist.exe',['/fo','csv','/nh'],{signal,timeout:4000}).then(out=>topMemory(out)).catch(gone);
  quick.catch(()=>{});
  let timer;
  const exact=await Promise.race([
    run('WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',PRIVATE_QUERY],{signal,timeout:patience}).then(out=>privateMemory(out)).catch(gone),
    new Promise(resolve=>{timer=setTimeout(resolve,patience,[]);})
  ]).finally(()=>clearTimeout(timer));
  return exact.length?exact:quick;
}
const xmlNumber=(xml,tag)=>{const m=String(xml).match(new RegExp(`<${tag}>\\s*(\\d+)\\s*</${tag}>`));return m?+m[1]:null;};
async function runPcInfo(control,{os=require('node:os'),fetch=globalThis.fetch,disk,signal,sleep,run=runTool,readFile=require('node:fs/promises').readFile,tempFile,displays,busyApps}={}){
  const verified=()=>({state:'verified',method:'system-read-back'});
  if(control==='memory'){
    const total=os.totalmem(),free=os.freemem(),used=Math.round((total-free)/total*100);
    return {message:`This PC has ${gigabytes(total)} of memory (RAM). ${gigabytes(free)} is free right now, so ${used}% is in use.`+(used>=90?' That’s nearly full, which slows things down. Closing browser tabs or apps you aren’t using frees it fastest.':''),evidence:verified('os-read')};
  }
  if(control==='windows-version'){
    const {name,build}=windowsName(os);
    return {message:build?`This PC runs ${name} (build ${build}).`:`This computer runs ${name}.`,evidence:verified('os-read')};
  }
  if(control==='gpu'){
    let list=[];try{const out=await run('WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command','Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion | ConvertTo-Json -Compress'],{signal});const data=JSON.parse(out||'[]');list=(Array.isArray(data)?data:[data]).filter(x=>x&&x.Name);}catch(error){if(signal?.aborted)throw error;}
    if(!list.length)throw new Error('Windows didn’t report a graphics card. Device Manager > Display adapters lists it.');
    const real=list.filter(x=>!/basic display|remote display|virtual/i.test(x.Name)),show=real.length?real:list;
    return {message:`This PC’s graphics: ${show.map(x=>x.Name.trim()+(x.DriverVersion?` (driver ${x.DriverVersion})`:'')).join(' and ')}.`+' For its video memory, open Task Manager > Performance > GPU.',evidence:verified('os-read')};
  }
  if(control==='username'){
    let name='';try{name=os.userInfo().username;}catch{}
    if(!name)throw new Error('Windows didn’t report the user name.');
    return {message:`You’re signed in to Windows as “${name}”${os.hostname?.()?` on ${os.hostname()}`:''}.`,evidence:verified('os-read')};
  }
  if(control==='screen'){
    let list=[];try{list=displays?await displays():[];}catch{}
    if(!list?.length)throw new Error('Windows didn’t report a screen. Settings > System > Display shows it.');
    const describe=(d,i)=>{const sf=d.scaleFactor||1,w=Math.round(d.size.width*sf),h=Math.round(d.size.height*sf),hz=Math.round(d.displayFrequency||0);
      const name=list.length>1?`${d.internal?'Built-in screen':d.label||`Screen ${i+1}`}: `:'';
      return `${name}${w} × ${h}${hz?` at ${hz} Hz`:''}, scaled to ${Math.round(sf*100)}%`;};
    const lines=list.map(describe);
    return {message:(list.length>1?`You have ${list.length} screens. ${lines.join('. ')}.`:`Your screen is ${lines[0]}.`)+' To change it, say “Change my screen resolution”.',evidence:verified('os-read')};
  }
  if(control==='battery-health'){
    const file=tempFile||require('node:path').join(os.tmpdir(),`talby-battery-${process.pid}-${Date.now()}.xml`);let xml='';
    try{await run('powercfg.exe',['/batteryreport','/xml','/output',file],{signal});xml=await readFile(file,'utf8');}catch(error){if(signal?.aborted)throw error;}finally{if(!tempFile)require('node:fs/promises').rm(file,{force:true}).catch(()=>{});}
    const design=xmlNumber(xml,'DesignCapacity'),full=xmlNumber(xml,'FullChargeCapacity'),cycles=xmlNumber(xml,'CycleCount');
    if(!xml){
      // powercfg fails outright on desktops and virtual machines with no battery: ask Windows whether one exists before calling it an error.
      let count=null;try{const n=String(await run('WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command','@(Get-CimInstance Win32_Battery).Count'],{signal})).trim();if(/^\d+$/.test(n))count=+n;}catch(error){if(signal?.aborted)throw error;}
      if(count===0)return {message:'This PC has no battery, so there’s no battery health to check.',evidence:verified('os-read')};
      throw new Error('Windows couldn’t produce a battery report on this PC.');
    }
    if(!design||!full)return {message:'This PC has no battery, so there’s no battery health to check.',evidence:verified('os-read')};
    const pct=Math.min(100,Math.round(full/design*100)),verdict=pct>=80?'That’s healthy.':pct>=60?'It’s worn: expect noticeably shorter battery life than when new.':'It’s heavily worn; a battery replacement would bring back most of its life.';
    return {message:`Your battery holds ${pct}% of the charge it held when new (${Math.round(full/1000)} of ${Math.round(design/1000)} Wh)${cycles?`, after ${cycles} charge cycles`:''}. ${verdict}`,evidence:verified('os-read')};
  }
  if(control==='architecture'){
    const arch=os.arch(),bits=/64/.test(arch)?'64-bit':'32-bit',chip=arch==='arm64'?' on an ARM processor':'';
    return {message:`This PC runs ${bits} Windows${chip}.`+(bits==='64-bit'?' Choose the 64-bit (x64'+(arch==='arm64'?' or ARM64':'')+') download when an app offers a choice.':''),evidence:verified('os-read')};
  }
  if(control==='mac'){
    const seen=new Map();for(const [name,list] of Object.entries(os.networkInterfaces()||{}))for(const x of list||[])if(!x.internal&&x.mac&&x.mac!=='00:00:00:00:00:00'&&!seen.has(x.mac))seen.set(x.mac,name);
    const all=[...seen].map(([mac,name])=>({mac:mac.toUpperCase().replace(/:/g,'-'),name}));
    if(!all.length)return {message:'No network adapter is connected right now, so Windows shows no MAC address.',evidence:verified('os-read')};
    return {message:`This PC’s MAC address is ${all[0].mac} (${all[0].name}).`+(all.length>1?` Other adapters: ${all.slice(1,3).map(x=>`${x.mac} (${x.name})`).join(', ')}.`:'')+' Windows may use a different, random address on some Wi-Fi networks for privacy.',evidence:verified('os-read')};
  }
  if(control==='computer-name')return {message:`This PC is called “${os.hostname()}”.`,evidence:verified('os-read')};
  if(control==='uptime'){
    const up=os.uptime();
    return {message:`This PC has been on for ${duration(up)} since its last restart.`+(up>7*86400?' A restart every few days keeps Windows quick and finishes updates.':''),evidence:verified('os-read')};
  }
  if(control==='ip'){
    const list=localAddresses(os);
    if(!list.length)return {message:'This PC isn’t connected to a network right now, so it has no IP address.',evidence:verified('os-read')};
    return {message:`This PC’s address on your network is ${list[0].address}.`+(list.length>1?` It also has ${list.slice(1,3).map(x=>x.address).join(' and ')} on other adapters.`:'')+' Your public internet address is assigned by your router, so Talby doesn’t look it up online.',evidence:verified('os-read')};
  }
  if(control==='cpu'){
    const cpus=os.cpus(),model=String(cpus[0]?.model||'').replace(/\s+/g,' ').replace(/\((?:R|TM)\)/gi,'').trim(),busy=await cpuBusy(os,{sleep});
    return {message:`${busy===null?'Windows didn’t report how busy the processor is.':`The processor is ${busy}% busy right now.`} It’s ${model?(/^[aeiou]/i.test(model)?'an ':'a ')+model:'a processor'} with ${cpus.length} threads.`,evidence:verified('os-read')};
  }
  if(control==='internet'){
    const r=await checkInternet({fetch,signal});
    if(r.ok)return {message:`Your internet is working. Talby reached Microsoft’s connection test in ${r.ms} ms${r.ms<150?', which is quick':r.ms>800?', which is slow':''}.`+' For a full download speed test, say “Open speedtest.net”.',evidence:verified('network-probe')};
    if(r.reason==='portal')return {message:'You’re connected, but a sign-in page is in the way (common on hotel or café Wi-Fi). Open your browser to sign in.',evidence:verified('network-probe')};
    const net=localAddresses(os).length;
    return {message:net?'Your internet isn’t working: this PC is on a network, but Talby couldn’t reach the internet. Restarting your router usually fixes it.':'Your internet isn’t working: this PC isn’t connected to any network. Say “Turn on Wi-Fi” or check the cable.',evidence:verified('network-probe')};
  }
  if(control==='health'){
    const procs=(process.platform==='win32'||run!==runTool)?memoryLeaders(run,{signal}):Promise.resolve([]);
    procs.catch(()=>{});
    const total=os.totalmem(),free=os.freemem(),mem=Math.round((total-free)/total*100),busy=await cpuBusy(os,{sleep}),up=os.uptime(),top=await procs,works=busyApps?require('./whats-wrong.cjs').whoWorks(await Promise.resolve(busyApps()).catch(error=>{if(signal?.aborted)throw error;return null;}))[0]:null;
    let space=null;try{space=disk?await disk():null;}catch{}
    const diskPct=space&&space.total>0?Math.round(space.free/space.total*100):null;
    const lines=[`Processor: ${busy===null?'not reported':busy+'% busy'}`,`Memory: ${mem}% in use (${gigabytes(free)} free of ${gigabytes(total)})`,...(top.length?[`Using the most memory: ${top.map(t=>`${t.name} ${gigabytes(t.bytes)}`).join(', ')}`]:[]),...(diskPct===null?[]:[`Disk: ${diskPct}% free`]),`On for ${duration(up)}`];
    const tips=[];
    if(works?.share>=25)tips.push(require('./whats-wrong.cjs').workLine(works));
    else if(busy!==null&&busy>=85)tips.push('The processor is very busy. Open Task Manager (say “Open Task Manager”) to see which app is using it.');
    if(mem>=85)tips.push(top[0]&&top[0].bytes>=total*0.15?`Memory is nearly full, and ${top[0].name} holds ${gigabytes(top[0].bytes)} of it. Say “Close ${top[0].name}” if you’re done with it, or close tabs you aren’t using.`:'Memory is nearly full. Closing browser tabs and apps you aren’t using frees it fastest.');
    if(diskPct!==null&&diskPct<10)tips.push('The disk is nearly full, which slows Windows down. Say “Free up space” to open storage settings.');
    if(up>7*86400)tips.push(`It hasn’t restarted in ${duration(up)}. A restart clears memory and finishes updates.`);
    return {message:lines.join('\n')+'\n\n'+(tips.length?tips.join('\n'):'Nothing looks wrong right now. If one app feels slow, it may be that app; restarting it usually helps.'),evidence:verified('os-read')};
  }
  throw new Error('This computer control is not supported.');
}

module.exports={runTool,topMemory,privateMemory,INFO_CONTROLS,parsePcInfo,runPcInfo,windowsName,localAddresses,duration,cpuBusy,checkInternet,CONNECT_TEST};
