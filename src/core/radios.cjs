'use strict';
// Turns the Wi-Fi or Bluetooth radio on or off through Windows.Devices.Radios, the same
// switch as the Quick Settings tile, then reads the radio's state back. Only the two
// fixed radio kinds and the two fixed states ever reach the script, so nothing the person
// says becomes code. A PC without that radio, or with the switch locked by policy or
// airplane mode, gets a clear answer instead of a guess.
const path=require('node:path'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const {WarmPowerShell}=require('./warm-powershell.cjs');

const KINDS=Object.freeze({wifi:'WiFi',bluetooth:'Bluetooth'});
const STATES=Object.freeze({on:'On',off:'Off'});
const POWERSHELL=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');

// 'read' only looks: it asks for no access and changes nothing.
function radioScript(kind,state){
  const read=state==='read';
  if(!Object.hasOwn(KINDS,kind)||!read&&!Object.hasOwn(STATES,state))throw new Error('Unsupported radio request.');
  return String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'})[0]
function Await($op,[Type]$type){$t=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$null=$t.Wait(-1);$t.Result}
${read?`$access='Allowed'`:`$access=Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])`}
$radios=Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
$radio=$radios|Where-Object{$_.Kind -eq '${KINDS[kind]}'}|Select-Object -First 1
if($null -eq $radio){[Console]::Out.Write((ConvertTo-Json @{found=$false} -Compress));exit 0}
$before=[string]$radio.State${read?`
[Console]::Out.Write((ConvertTo-Json @{found=$true;access=$access;before=$before;state=$before} -Compress));exit 0`:''}
if([string]$access -ne 'Allowed'){[Console]::Out.Write((ConvertTo-Json @{found=$true;access=[string]$access;before=$before;state=$before} -Compress));exit 0}
$result=[string](Await ($radio.SetStateAsync('${STATES[state]}')) ([Windows.Devices.Radios.RadioAccessStatus]))
$deadline=(Get-Date).AddSeconds(3)
while([string]$radio.State -ne '${STATES[state]}' -and (Get-Date) -lt $deadline){Start-Sleep -Milliseconds 100}
[Console]::Out.Write((ConvertTo-Json @{found=$true;access=$result;before=$before;state=[string]$radio.State} -Compress))`;
}

let warmShell=null;
const shell=()=>warmShell||=new WarmPowerShell({binary:POWERSHELL(),fallback:promisify(execFile)});
function closeRadios(){warmShell?.close();warmShell=null;}

// Returns {found, access, before, state} with state 'On', 'Off' or 'Disabled' as Windows reports it.
async function setRadio(kind,state,{signal,run,timeout=12000}={}){
  if(process.platform!=='win32')throw Object.assign(new Error('Switching radios needs Windows.'),{notStarted:true});
  const exec=run||((binary,args,options)=>shell().run(binary,args,options));
  let stdout='';
  try{({stdout}=await exec(POWERSHELL(),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(radioScript(kind,state),'utf16le').toString('base64')],{windowsHide:true,timeout,maxBuffer:65536,signal}));}
  catch(error){stdout=error?.stdout||'';if(!stdout)throw Object.assign(new Error('Windows did not answer.'),{mayHaveRun:true});}
  let data;try{data=JSON.parse(String(stdout).trim());}catch{throw Object.assign(new Error('Windows returned an invalid result.'),{mayHaveRun:true});}
  if(data.found!==true)return {found:false};
  const clean=v=>typeof v==='string'&&/^[A-Za-z]{1,24}$/.test(v)?v:'Unknown';
  return {found:true,access:clean(data.access),before:clean(data.before),state:clean(data.state)};
}

module.exports={KINDS,STATES,radioScript,setRadio,closeRadios};
