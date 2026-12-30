'use strict';
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);
const path=require('node:path');
// Read-only probes. Never write Windows associations or expose nearby SSIDs.
async function readWindowsOutcome(kind,signal){
  if(process.platform!=='win32')return null;
  const dir=path.join(process.env.SystemRoot,'System32');
  try{
    const options={windowsHide:true,timeout:6000,signal};
    if(kind==='browser'){
      const ids=await Promise.all(['http','https'].map(async protocol=>{
        const key='HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\'+protocol;
        const query=async suffix=>(await exec(path.join(dir,'reg.exe'),['query',key+suffix,'/v','ProgId'],options)).stdout;
        const entries=await exec(path.join(dir,'reg.exe'),['query',key],options);
        const stdout=await query(entries.stdout.includes('UserChoiceLatest')?'\\UserChoiceLatest\\ProgId':'\\UserChoice');
        const id=/ProgId\s+REG_SZ\s+(\S+)/i.exec(stdout)?.[1];
        if(/^ChromeHTML(?:\..+)?$/i.test(id))return 'Google Chrome';
        if(/^MSEdgeHTM$/i.test(id))return 'Microsoft Edge';
        if(/^FirefoxURL(?:-.+)?$/i.test(id))return 'Firefox';
      }));
      return ids[0]&&ids[0]===ids[1]?ids[0]:null;
    }
    if(kind==='wifi'){
      const {stdout}=await exec(path.join(dir,'WindowsPowerShell','v1.0','powershell.exe'),
        ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';$a=@(Get-NetAdapter -Physical);if($a.Count -and !($a|Where-Object {$_.NdisPhysicalMedium -in 1,9 -or $_.InterfaceType -eq 71 -or $_.PhysicalMediaType -match '802.11|Wireless'})){'no-wifi'}"],options);
      return stdout.trim()==='no-wifi'?'no-wifi':null;
    }
  }catch{signal?.throwIfAborted();}
  return null;
}
module.exports={readWindowsOutcome};
