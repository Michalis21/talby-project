'use strict';
// CAT-A424: opens the real installer the way a person does (its window, one press of Install) and checks that Talby
// opens by itself, setup closes, and both can be removed again. For a clean CI runner: it refuses to touch existing data.
// Usage: node scripts/installer-opens-check.cjs <Talby-Setup-*.exe> <empty work folder> <report.json>
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process'),{setTimeout:wait}=require('node:timers/promises');
require('./link-guard.cjs').assertPackageClean();
const [installer,work,output]=process.argv.slice(2);
if(process.platform!=='win32'||!process.env.CI||![installer,work,output].every(p=>p&&path.isAbsolute(p))||/\s/.test(work)){console.error('Windows CI only, with absolute paths and no spaces in the work folder.');process.exit(2);}
const profile=path.join(process.env.APPDATA,'talby-desktop'),dir=path.join(work,'Talby'),exe=path.join(dir,'Talby.exe');
if(fs.existsSync(profile)||fs.existsSync(dir)){console.error('Talby is already here; this check only runs on a clean account.');process.exit(2);}
const report={checks:[],pages:[],timings:{}},record=(name,passed,detail)=>{report.checks.push({name,passed:Boolean(passed),detail});console.log(`${passed?'PASS':'FAIL'} ${name}${detail===undefined?'':' · '+JSON.stringify(detail)}`);};
const ps=script=>spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true,timeout:60000});
// The setup window's readable text and buttons; with press, clicks the button of that name.
const look=press=>{
  const run=ps(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root=[Windows.Automation.AutomationElement]::RootElement
$win=$root.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)|Where-Object{$_.Current.Name -match '^Talby.*Setup' -and $_.Current.ClassName -eq '#32770'}|Select-Object -First 1
if(-not $win){'null';exit}
$all=@($win.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition)|Where-Object{-not $_.Current.IsOffscreen})
$pressed=$false
if('${press||''}'){$b=$all|Where-Object{$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' -and ($_.Current.Name -replace '&','') -eq '${press||''}' -and $_.Current.IsEnabled}|Select-Object -First 1;if($b){$b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke();$pressed=$true}}
[pscustomobject]@{pressed=$pressed;text=@($all|ForEach-Object{$_.Current.Name}|Where-Object{$_})}|ConvertTo-Json -Compress`);
  try{return JSON.parse(run.stdout.trim());}catch{return null;}
};
const talbyWindow=()=>/\S/.test(ps(`(Get-Process Talby -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0 -and $_.Path -eq '${exe.replace(/'/g,"''")}'}).Id`).stdout||'');
async function until(fn,ms,step=250){const end=Date.now()+ms;while(Date.now()<end){const value=await fn();if(value)return value;await wait(step);}return null;}
(async()=>{
  fs.mkdirSync(work,{recursive:true});
  const setup=spawn(installer,['/D='+dir],{stdio:'ignore',windowsVerbatimArguments:true});let code=null;setup.once('exit',value=>{code=value??-1;});
  const first=await until(()=>look(),60000);report.pages.push(first);
  record('The first page asks only where, and says Talby opens by itself',first?.text.some(t=>/opens by itself/.test(t))&&!first.text.some(t=>/anyone|all users/i.test(t)),first?.text);
  const from=Date.now(),pressed=await until(()=>look('Install')?.pressed,15000);
  record('One press of Install starts it',pressed);
  const opened=await until(talbyWindow,240000);report.timings.installToWindowMs=Date.now()-from;
  record('Talby opens by itself when setup is done',opened,{ms:report.timings.installToWindowMs});
  record('Setup closes without a finish page',await until(()=>code!==null,15000)&&code===0,{code});
  if(code===null){report.pages.push(look());setup.kill();}
})().catch(error=>record('The check ran to its end',false,error.message)).finally(async()=>{
  ps(`Get-Process Talby -ErrorAction SilentlyContinue|Where-Object{$_.Path -eq '${exe.replace(/'/g,"''")}'}|Stop-Process -Force`);await wait(1500);
  const uninstall=path.join(dir,'Uninstall Talby.exe');if(fs.existsSync(uninstall))spawnSync(uninstall,['/S'],{windowsHide:true,timeout:120000});
  const lnk=path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','Talby.lnk');
  record('It uninstalls cleanly',await until(()=>!fs.existsSync(exe)&&!fs.existsSync(lnk),60000));
  // Leaves the account as clean as it was, without deleting: what this run made is set aside under another name.
  await wait(3000);if(fs.existsSync(profile))fs.renameSync(profile,profile+'-opened-check');
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  const failed=report.checks.filter(c=>!c.passed);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,[`## Open the file, press Install: ${failed.length?'FAIL':'PASS'}`,'',...report.checks.map(c=>`- ${c.passed?'✅':'❌'} ${c.name}${c.detail===undefined?'':` · \`${JSON.stringify(c.detail)}\``}`),''].join('\n')+'\n');
  process.exit(failed.length?1:0);
});
