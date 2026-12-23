'use strict';
// "Eject my USB stick" (CAT-A391): the tray icon nobody finds, in one sentence. Windows itself ejects it, and Talby only
// says it is safe once Windows no longer lists the drive. When a file is still open it says so, instead of leaving you to guess.
const PS='WindowsPowerShell\\v1.0\\powershell.exe';
const THING='(?:usb(?: (?:stick|drive|key|disk|flash drive|device))?|(?:flash|thumb|pen|memory|removable) ?(?:drive|stick|disk)|(?:sd|memory) card|stick|drive)';
const ASK=new RegExp(`^(?:please )?(?:(?:safely )?(?:eject|unmount|remove|disconnect)(?: safely)?) (?:the |my |this )?(?:${THING}(?: safely)?(?: \\(?([a-z])(?::|\\))?)?|drive ([a-z])(?: drive)?:?|([a-z]) drive|([a-z]):)$|^(?:is it safe to|can i(?: safely)?) (?:remove|unplug|pull out|take out) (?:the |my |this )?${THING}(?: now)?$`,'i');
function parseEject(text){
  if(typeof text!=='string'||text.length>80)return null;
  const s=text.trim().replace(/[.!?]+$/,'').replace(/^(?:can|could) you /i,'').replace(/\s+/g,' '),m=ASK.exec(s);
  if(!m||/^(?:remove|disconnect) (?:the |my |this )?(?:drive|stick)$/i.test(s))return null;
  const letter=m.slice(1).find(Boolean);
  return {type:'help',topic:'eject',...(letter?{letter:letter.toUpperCase()}:{}),...(/^(?:is it|can i)/i.test(s)?{ask:true}:{})};
}
const LIST="Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' | Where-Object { $_.Size } | ForEach-Object { [pscustomobject]@{letter=$_.DeviceID.Substring(0,1);name=[string]$_.VolumeName;size=[double]$_.Size} } | ConvertTo-Json -Compress";
// The letter is one checked character. Windows ejects in its own time, so the script waits until the drive is gone, at most 6 s.
const ejectScript=letter=>`$d='${letter}:';(New-Object -ComObject Shell.Application).NameSpace(17).ParseName($d).InvokeVerb('Eject');for($i=0;$i -lt 40;$i++){Start-Sleep -Milliseconds 150;if(-not (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$d' and Size > 0")){'gone';exit}};'there'`;
function readDrives(out){
  let data=[];try{data=JSON.parse(String(out).trim()||'[]');}catch{throw new Error('Windows didn’t list the drives. Try again in a moment.');}
  return (Array.isArray(data)?data:[data]).filter(d=>d&&/^[A-Z]$/.test(d.letter)).slice(0,10).map(d=>({letter:d.letter,name:String(d.name||'').replace(/[\u0000-\u001f“”"]/g,'').slice(0,32)}));
}
const called=d=>d.name?`“${d.name}” (${d.letter}:)`:`the drive ${d.letter}:`;
async function runEject({letter,ask},{run,signal,platform=process.platform}){
  if(platform!=='win32')return 'Ejecting a drive works in Talby on Windows.';
  const shell=(script,timeout)=>run(PS,['-NoProfile','-NonInteractive','-STA','-Command',script],{signal,timeout}),drives=readDrives(await shell(LIST,8000));
  if(!drives.length)return ask?'Yes. Windows doesn’t see a USB stick or memory card right now, so there is nothing left to eject.':'I don’t see a USB stick or memory card in this PC. For an external hard drive, use the “Safely Remove Hardware” icon next to the clock.';
  const pick=letter?drives.find(d=>d.letter===letter):drives.length===1?drives[0]:null;
  if(!pick)return letter?`${letter}: isn’t a USB stick or memory card, so I left it alone. I see ${drives.map(called).join(' and ')}.`:`Which one? I see ${drives.map(called).join(' and ')}. Say “Eject drive ${drives[0].letter}”.`;
  if(ask)return `Not yet. ${called(pick).replace(/^./,c=>c.toUpperCase())} is still connected. Say “Eject drive ${pick.letter}” first, and I’ll tell you when it’s safe.`;
  if(String(await shell(ejectScript(pick.letter),12000)).trim().endsWith('gone'))return `It’s safe to take out ${called(pick)} now.`;
  return `Windows couldn’t eject ${called(pick)}, usually because a file on it is still open. Close it and say “Eject drive ${pick.letter}” again. Don’t pull it out yet.`;
}
module.exports={parseEject,runEject,readDrives,ejectScript};
