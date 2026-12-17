'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Proves automatic updates end to end on a clean Windows account (PKG-004, OPS-004 dry run):
// installs an older Talby built for a test update channel, serves a newer installer and a
// latest.json signed with a throwaway Ed25519 key over local https, and lets the installed app
// find, download, verify and install the update through its own About-window actions. Then it
// checks the newer version replaced the older one in place, started again, and kept the
// person's conversations and settings. A tampered latest.json is offered first and must be refused.
// Windows only; meant for a CI runner or VM. It trusts a local test certificate for the run and
// removes it afterwards.
// Usage: node scripts/update-e2e-check.cjs <old installer> <new installer> <new version> <test private key.pem> <empty work folder> <report.json>
const fs=require('node:fs'),path=require('node:path'),https=require('node:https'),crypto=require('node:crypto'),{spawn,spawnSync}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const {sign}=require('./release-update.cjs');

const [oldInstaller,newInstaller,newVersion,keyFile,work,output]=process.argv.slice(2);
if(process.platform!=='win32'||!output||![oldInstaller,newInstaller,keyFile,work,output].every(p=>path.isAbsolute(p))){
  console.error('Usage on Windows: node scripts/update-e2e-check.cjs <old installer> <new installer> <new version> <private.pem> <empty work folder> <report.json> (absolute paths)');process.exit(2);
}
if(/\s/.test(work)){console.error('The work folder must not contain spaces (NSIS /D= is unquoted).');process.exit(2);}
fs.mkdirSync(work,{recursive:true});
if(fs.readdirSync(work).length){console.error('The work folder must be empty.');process.exit(2);}

const PORT=Number(process.env.TALBY_TEST_FEED_PORT||47443);
const installDir=path.join(work,'installed'),exe=path.join(installDir,'Talby.exe'),uninstaller=path.join(installDir,'Uninstall Talby.exe');
const profile=path.join(process.env.APPDATA,'talby-desktop'),store=path.join(profile,'talby.json');
const report={scope:'Installed older Talby updates itself to the newer installer from a signed https feed on a clean Windows account (CI runner).',checks:[],timings:{},requests:[],errors:[]};
const record=(name,passed,detail)=>{report.checks.push({name,passed:Boolean(passed),...(detail===undefined?{}:{detail})});console.log(`${passed?'PASS':'FAIL'} ${name}${detail===undefined?'':' · '+JSON.stringify(detail)}`);};
async function until(fn,ms,step=250){const end=Date.now()+ms;while(Date.now()<end){try{const v=await fn();if(v)return v;}catch{}await wait(step);}return null;}
const running=()=>/Talby\.exe/i.test(spawnSync('tasklist',['/FI','IMAGENAME eq Talby.exe','/NH'],{encoding:'utf8'}).stdout||'');
// Windows PowerShell 5.1 must not inherit PowerShell 7's module path (CI steps run in pwsh), or its
// Cert: drive and PKI cmdlets fail to load ("Cannot find drive. A drive with the name 'Cert' does not exist").
const ps51Env=Object.fromEntries(Object.entries(process.env).filter(([k])=>k.toUpperCase()!=='PSMODULEPATH'));
const ps=script=>spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Import-Module Microsoft.PowerShell.Security,PKI -ErrorAction SilentlyContinue;'+script],{encoding:'utf8',windowsHide:true,timeout:60000,env:ps51Env});
// Windows file versions use the fixed build number, so the installed app code (app.asar) tells versions apart.
const asar=path.join(installDir,'resources','app.asar');
function appCode(){try{return crypto.createHash('sha256').update(fs.readFileSync(asar)).digest('hex');}catch{return null;}}
function kill(){spawnSync('taskkill',['/IM','Talby.exe','/T','/F'],{stdio:'ignore'});}

// A localhost certificate trusted only for this run (Chromium's network stack reads the Windows store).
let thumbprint=null;
function trustTestCertificate(){
  const pfx=path.join(work,'feed.pfx'),cer=path.join(work,'feed.cer');
  const r=ps(`$ErrorActionPreference='Stop';$c=New-SelfSignedCertificate -DnsName 'localhost' -CertStoreLocation Cert:\\LocalMachine\\My -NotAfter (Get-Date).AddDays(1) -KeyExportPolicy Exportable;`+
    `$p=ConvertTo-SecureString -String 'talby-test' -Force -AsPlainText;Export-PfxCertificate -Cert $c -FilePath '${pfx}' -Password $p|Out-Null;`+
    `Export-Certificate -Cert $c -FilePath '${cer}'|Out-Null;Import-Certificate -FilePath '${cer}' -CertStoreLocation Cert:\\LocalMachine\\Root|Out-Null;$c.Thumbprint`);
  if(r.status!==0)throw new Error('Could not create the test certificate: '+(r.stderr||'').slice(-300));
  thumbprint=r.stdout.trim().split(/\r?\n/).pop();
  return fs.readFileSync(pfx);
}
function forgetTestCertificate(){if(thumbprint)ps(`Remove-Item -LiteralPath Cert:\\LocalMachine\\Root\\${thumbprint},Cert:\\LocalMachine\\My\\${thumbprint} -ErrorAction SilentlyContinue`);}

function serve(pfx,feedDir,state){
  const server=https.createServer({pfx,passphrase:'talby-test'},(req,res)=>{
    const name=decodeURIComponent(new URL(req.url,'https://localhost').pathname.replace(/^\/feed\//,''));
    report.requests.push({path:req.url,at:Date.now()});
    if(name==='latest.json'&&state.tampered){res.writeHead(200,{'content-type':'application/json'});return res.end(state.tampered);}
    const file=path.join(feedDir,path.basename(name));
    if(!req.url.startsWith('/feed/')||!fs.existsSync(file)){res.writeHead(404);return res.end('missing');}
    res.writeHead(200,{'content-length':fs.statSync(file).size,'content-type':name.endsWith('.json')?'application/json':'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(PORT,()=>resolve(server));});
}

async function main(){
  // 1. The feed: the newer installer and its signed latest.json, plus a tampered copy offered first.
  const feedDir=path.join(work,'feed');fs.mkdirSync(feedDir);
  const feedInstaller=path.join(feedDir,path.basename(newInstaller));fs.copyFileSync(newInstaller,feedInstaller);
  const {manifest}=await sign({key:keyFile,installer:feedInstaller,version:newVersion});
  const tampered=JSON.stringify({...manifest,sha512:crypto.createHash('sha512').update('not the installer').digest('base64')});
  const state={tampered};
  const server=await serve(trustTestCertificate(),feedDir,state);

  // 2. Install the older version silently; the person's data from earlier runs stays in the standard profile.
  let started=Date.now();
  const install=spawnSync(oldInstaller,['/S','/D='+installDir],{windowsHide:true,timeout:300000});
  report.timings.installMs=Date.now()-started;
  const oldCode=appCode();
  record('The older version installs silently',install.status===0&&fs.existsSync(exe)&&fs.existsSync(uninstaller)&&Boolean(oldCode),{status:install.status});

  const {_electron}=require('playwright-core');
  let app=await _electron.launch({executablePath:exe,timeout:60000});
  let page=await until(()=>app.windows().find(w=>w.url().endsWith('/index.html')),30000);
  await page.waitForFunction(async()=>Boolean(await window.talby?.snapshot()),{},{timeout:30000});
  // Something the person would lose if an update replaced their data: a chat with a unique message.
  const marker=`keep note ${crypto.randomBytes(6).toString('hex')}`;
  await page.evaluate(text=>window.talby.command(`Add task ${text}`),marker).catch(e=>report.errors.push('Seeding a chat: '+e.message));
  const seeded=await until(()=>fs.existsSync(store)&&fs.readFileSync(store,'utf8').includes(marker),20000);
  record('The older version saves a conversation to the standard profile',seeded);
  const status0=await page.evaluate(()=>window.talby.updates('view'));
  record('Updates are on in the installed older version',status0.enabled===true&&status0.currentVersion!==newVersion,{enabled:status0.enabled,offReason:status0.offReason,version:status0.currentVersion});

  // 3. A latest.json whose checksum does not match its signature is refused and nothing is downloaded.
  const refused=await page.evaluate(()=>window.talby.updates('check'));
  record('A tampered update offer is refused',refused.state==='error'&&/signature/i.test(refused.error||'')&&!refused.ready,{state:refused.state,error:refused.error});
  record('Nothing was downloaded from the tampered offer',!report.requests.some(r=>r.path.endsWith('.exe')));

  // 4. The genuine offer: check, download in the background, verify.
  state.tampered=null;
  started=Date.now();
  await page.evaluate(()=>window.talby.updates('check'));
  const ready=await until(async()=>{const s=await page.evaluate(()=>window.talby.updates('view'));return s.state==='ready'?s:(s.state==='error'?Promise.reject(new Error(s.error)):null);},240000,500)
    .catch(e=>{report.errors.push('Download: '+e.message);return null;});
  report.timings.checkToReadyMs=ready?Date.now()-started:null;
  record('The newer version downloads and passes the signature and SHA-512 checks',ready?.ready?.version===newVersion,{version:ready?.ready?.version,ms:report.timings.checkToReadyMs});

  // 5. Restart and update: Talby quits, the installer runs silently in the same folder, Talby starts again.
  started=Date.now();
  const gone=new Promise(resolve=>app.process().once('exit',resolve));
  await page.evaluate(()=>window.talby.updates('install-now')).catch(()=>{});
  await Promise.race([gone,wait(20000)]);
  // The installer replaces the app code in place; wait until it is new and no longer changing.
  let last=null;
  const updated=await until(()=>{const now=appCode();const stable=now&&now!==oldCode&&now===last&&!running();last=now;return stable||(now&&now!==oldCode&&running());},300000,2000);
  report.timings.installUpdateMs=updated?Date.now()-started:null;
  record('The installed app is replaced by the newer version in the same folder',updated,{ms:report.timings.installUpdateMs});
  const restarted=await until(()=>running(),60000,500);
  report.timings.restartMs=restarted?Date.now()-started:null;
  record('Talby starts again by itself after updating',restarted,{ms:report.timings.restartMs});
  record('Only one Talby is installed (no second copy next to the first)',fs.readdirSync(path.dirname(installDir)).filter(n=>/^installed/i.test(n)).length===1&&fs.existsSync(uninstaller));
  await wait(3000);kill();await until(()=>!running(),15000);

  // 6. The newer version opens with the person's conversation and reports its own version.
  app=await _electron.launch({executablePath:exe,timeout:60000});
  page=await until(()=>app.windows().find(w=>w.url().endsWith('/index.html')),30000);
  const snap=await page.waitForFunction(async()=>{const s=await window.talby?.snapshot();return s&&{version:s.version,chats:s.chats.length};},{},{timeout:30000}).then(h=>h.jsonValue());
  record('The updated app reports the newer version',snap.version===newVersion,snap);
  record('The conversation written before the update is still there',fs.readFileSync(store,'utf8').includes(marker),{chats:snap.chats});
  // Something written by the newer version, for the rollback drill below.
  const newerMarker=`newer note ${crypto.randomBytes(6).toString('hex')}`;
  await page.evaluate(text=>window.talby.command(`Add task ${text}`),newerMarker).catch(e=>report.errors.push('Seeding in the newer version: '+e.message));
  record('The newer version saves a conversation too',await until(()=>fs.readFileSync(store,'utf8').includes(newerMarker),20000));
  await app.close().catch(()=>{});kill();await until(()=>!running(),15000);

  // 6b. Rollback drill (RELEASE_AND_ROLLBACK_RUNBOOK.md, "Desktop: reinstall N-1"): the previous installer
  // goes over the newer version in the same folder, and the older app still opens the person's data,
  // including what the newer version wrote, because profile changes are additive.
  started=Date.now();
  const rollback=spawnSync(oldInstaller,['/S','/D='+installDir],{windowsHide:true,timeout:300000});
  const rolledBack=await until(()=>appCode()===oldCode&&!running(),120000,1000);
  report.timings.rollbackMs=rolledBack?Date.now()-started:null;
  record('Rollback: the previous installer puts the older version back in the same folder',rollback.status===0&&rolledBack,{status:rollback.status,ms:report.timings.rollbackMs});
  kill();await until(()=>!running(),15000);
  app=await _electron.launch({executablePath:exe,timeout:60000});
  page=await until(()=>app.windows().find(w=>w.url().endsWith('/index.html')),30000);
  const back=await page.waitForFunction(async()=>{const s=await window.talby?.snapshot();return s&&{version:s.version,chats:s.chats.length};},{},{timeout:30000}).then(h=>h.jsonValue()).catch(e=>{report.errors.push('Rollback start: '+e.message);return null;});
  record('Rollback: the older version starts and reports its own version',Boolean(back)&&back.version!==newVersion,back||undefined);
  const kept=fs.readFileSync(store,'utf8');
  record('Rollback: conversations from before and after the update are both kept',kept.includes(marker)&&kept.includes(newerMarker),{chats:back?.chats});
  await app.close().catch(()=>{});kill();await until(()=>!running(),15000);

  // 7. Clean up: uninstall, keep the data.
  spawnSync(uninstaller,['/S'],{windowsHide:true,timeout:120000});
  record('Uninstalling after the update removes the app',await until(()=>!fs.existsSync(exe),60000));
  server.close();
}

main().catch(error=>{report.errors.push(error.message);console.error(error);}).finally(()=>{
  kill();forgetTestCertificate();
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  const failed=report.checks.filter(c=>!c.passed);
  const lines=[`## Automatic update from an older installed version, then rollback: ${failed.length||report.errors.length?'FAIL':'PASS'}`,'',`${report.checks.length-failed.length}/${report.checks.length} checks passed · timings ${JSON.stringify(report.timings)}`,'',...report.checks.map(c=>`- ${c.passed?'✅':'❌'} ${c.name}${c.detail?` · \`${JSON.stringify(c.detail)}\``:''}`)];
  if(report.errors.length)lines.push('','Errors:',...report.errors.map(e=>'- '+e));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
  console.log(lines.join('\n'));
  process.exit(failed.length||report.errors.length?1:0);
});
